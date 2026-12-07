// Peloton anonyme : les autres coureurs de la zone visible, avancés en mémoire jusqu'à « maintenant »
// avec le moteur (rien n'est écrit), avec leurs positions de l'heure à venir pour que l'app les anime.
// Aucune donnée qui identifie le joueur : ni pseudo, ni identifiant (une clé opaque, propre à ce serveur).
import { createHash, randomBytes } from "node:crypto";
import { avancer } from "../moteur/moteur.ts";
import type { Minute } from "../moteur/types.ts";
import { badgesRecents } from "./palmares.ts";
import {
  apresAvance,
  ctx,
  ErreurJeu,
  iso,
  parcouruSurEtape,
  position,
  verifier,
  type Charge,
  type CyclisteAnonyme,
  type Jeu,
  type LigneCoureur,
  type LigneEtape,
  type VuePeloton,
} from "./jeu.ts";

const SEL = randomBytes(16);
const cle = (coureurId: string) => createHash("sha256").update(SEL).update(coureurId).digest("base64url").slice(0, 16);

type Zone = { ouest: number; sud: number; est: number; nord: number };

function lireZone(brut: string | null): Zone {
  const n = (brut ?? "").split(",").map(Number);
  const [ouest, sud, est, nord] = n;
  const ok =
    n.length === 4 &&
    n.every(Number.isFinite) &&
    ouest < est &&
    sud < nord &&
    ouest >= -180 &&
    est <= 180 &&
    sud >= -90 &&
    nord <= 90;
  if (!ok) throw new ErreurJeu(400, "zone", "Zone invalide : ouest,sud,est,nord en degrés.");
  return { ouest, sud, est, nord };
}

const dans = (z: Zone, lon: number, lat: number) => lon >= z.ouest && lon <= z.est && lat >= z.sud && lat <= z.nord;

/** Joueur fictif : `apresAvance` le recopie sans le lire, et rien de lui ne sort d'ici. */
const ANONYME: Charge["joueur"] = { pseudo: "", compte: "normal", cycliste: null, apparence: { couleur: "", velo: null }, direction: null };

export async function peloton(j: Jeu, joueurId: string, zoneBrute: string | null, t: Minute): Promise<VuePeloton> {
  const z = lireZone(zoneBrute);
  const { max, candidatsMax, margeDeg, zoneMaxDeg, dureeMin, pasMin, retardMaxH } = j.p.peloton;
  // Vue très dézoomée : on n'affiche personne plutôt que 30 points tirés de toute la France.
  if (z.est - z.ouest > zoneMaxDeg || z.nord - z.sud > zoneMaxDeg) return { cyclistes: [] };

  // Candidats d'après leur dernière position enregistrée, dans une zone élargie : un coureur a pu entrer
  // dans la zone visible depuis. Les plus récemment actifs d'abord.
  const coureurs = verifier(
    await j.db
      .from("coureurs")
      .select("id, joueur_id, etat, version, lon, lat")
      .neq("joueur_id", joueurId)
      .gte("lon", z.ouest - margeDeg)
      .lte("lon", z.est + margeDeg)
      .gte("lat", z.sud - margeDeg)
      .lte("lat", z.nord + margeDeg)
      .order("maj_le", { ascending: false })
      .limit(candidatsMax),
    "Peloton",
  ) as LigneCoureur[];
  if (!coureurs.length) return { cyclistes: [] };
  const etapes = verifier(
    await j.db
      .from("etapes")
      .select("*")
      .in("coureur_id", coureurs.map((c) => c.id))
      .in("statut", ["en_cours", "en_file"]),
    "Étapes du peloton",
  ) as LigneEtape[];

  const cyclistes: CyclisteAnonyme[] = [];
  for (const coureur of coureurs) {
    if (cyclistes.length >= max) break;
    // La tâche minute avance chaque coureur au moins toutes les quelques heures : un état très ancien
    // (ou postérieur à « maintenant ») est une anomalie qu'on ne rattrape pas ici, à chaque affichage.
    if (coureur.etat.t > t || t - coureur.etat.t > retardMaxH * 60) continue;
    const siennes = etapes.filter((e) => e.coureur_id === coureur.id);
    let c: Charge = {
      joueur: ANONYME,
      coureur,
      etape: siennes.find((e) => e.statut === "en_cours") ?? null,
      file: siennes.filter((e) => e.statut === "en_file").sort((a, b) => (a.rang ?? 0) - (b.rang ?? 0)),
    };
    const trace: CyclisteAnonyme["trace"] = [];
    let maintenant: Pick<CyclisteAnonyme, "niveau" | "etape"> | null = null;
    for (let k = 0; k * pasMin <= dureeMin; k++) {
      const tk = t + k * pasMin;
      if (tk > c.coureur.etat.t) {
        const r = avancer(c.coureur.etat, tk, ctx(j));
        c = apresAvance(c, r.etat, r.evenements).charge;
      }
      const ici = position(c);
      trace.push({ t: iso(tk), lon: ici.lon, lat: ici.lat });
      maintenant ??= {
        niveau: c.coureur.etat.niveau,
        etape: c.etape && { arrivee: c.etape.arrivee_nom, distanceM: c.etape.distance_m, parcouruM: Math.round(parcouruSurEtape(c.etape, c.coureur.etat)) },
      };
      // Hors de la zone maintenant : inutile de calculer la suite.
      if (k === 0 && !dans(z, ici.lon, ici.lat)) break;
    }
    if (!maintenant || !dans(z, trace[0].lon, trace[0].lat)) continue;
    cyclistes.push({ cle: cle(coureur.id), ...maintenant, badges: badgesRecents(c.coureur.etat, t, j.p), trace });
  }
  return { cyclistes };
}
