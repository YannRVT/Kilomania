// Peloton anonyme : les autres coureurs de la zone visible, avancés en mémoire jusqu'à « maintenant »
// avec le moteur (rien n'est écrit), avec leurs positions de l'heure à venir pour que l'app les anime.
// Aucune donnée qui identifie un inconnu : ni pseudo, ni identifiant (une clé opaque, propre à ce serveur).
// Les amis et les membres du groupe de ligue (phase 16) viennent à part, avec pseudo et maillot.
import { createHash, randomBytes } from "node:crypto";
import { avancer } from "../moteur/moteur.ts";
import { idSemaine, semaineDe } from "../moteur/semaine.ts";
import type { Minute } from "../moteur/types.ts";
import { idsAmis } from "./amis.ts";
import { badgesRecents } from "./palmares.ts";
import {
  apparence,
  apresAvance,
  ctx,
  ErreurJeu,
  iso,
  parcouruSurEtape,
  position,
  verifier,
  type Charge,
  type Cycliste,
  type CyclisteAnonyme,
  type CyclisteConnu,
  type VueConnus,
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
const ANONYME: Charge["joueur"] = { pseudo: "", compte: "normal", unites: "km", cycliste: null, apparence: { couleur: "", velo: null, casque: null, trace: null }, direction: null };

/** Trace d'un coureur de maintenant à `dureeMin` (avancé en mémoire) ; null s'il est trop en retard ou hors zone. */
function suivre(j: Jeu, coureur: LigneCoureur, siennes: LigneEtape[], t: Minute, z: Zone | null): Omit<CyclisteAnonyme, "cle"> | null {
  const { dureeMin, pasMin, retardMaxH } = j.p.peloton;
  // La tâche minute avance chaque coureur au moins toutes les quelques heures : un état très ancien
  // (ou postérieur à « maintenant ») est une anomalie qu'on ne rattrape pas ici, à chaque affichage.
  if (coureur.etat.t > t || t - coureur.etat.t > retardMaxH * 60) return null;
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
    if (k === 0 && z && !dans(z, ici.lon, ici.lat)) return null;
  }
  if (!maintenant) return null;
  return { ...maintenant, badges: badgesRecents(c.coureur.etat, t, j.p), trace };
}

const etapesDe = async (j: Jeu, coureurs: LigneCoureur[]) =>
  coureurs.length
    ? (verifier(
        await j.db.from("etapes").select("*").in("coureur_id", coureurs.map((c) => c.id)).in("statut", ["en_cours", "en_file"]),
        "Étapes du peloton",
      ) as LigneEtape[])
    : [];

type Joueur = { id: string; pseudo: string; compte: string; cycliste: Cycliste | null; coureurs: LigneCoureur | LigneCoureur[] | null };

/**
 * Amis (toujours, à toute distance) et membres du groupe de ligue de la semaine, avec pseudo et maillot.
 * Un compte « jeune » n'est montré que s'il est ami : pour les autres, il reste un point anonyme.
 */
export async function connus(j: Jeu, joueurId: string, t: Minute): Promise<VueConnus> {
  return { connus: await lesConnus(j, joueurId, t) };
}

async function lesConnus(j: Jeu, joueurId: string, t: Minute): Promise<CyclisteConnu[]> {
  const amis = new Set((await idsAmis(j, joueurId)).map((a) => a.id));
  const groupe = verifier(
    await j.db.from("ligue_membres").select("groupe_id").eq("joueur_id", joueurId).eq("semaine", idSemaine(semaineDe(t).debut)).maybeSingle(),
    "Groupe de ligue",
  ) as { groupe_id: string } | null;
  const ligue = groupe
    ? (verifier(await j.db.from("ligue_membres").select("joueur_id").eq("groupe_id", groupe.groupe_id), "Membres du groupe") as { joueur_id: string }[])
        .map((m) => m.joueur_id)
        .filter((id) => id !== joueurId && !amis.has(id))
    : [];
  const ids = [...amis, ...ligue];
  if (!ids.length) return [];
  const joueurs = (
    verifier(
      await j.db.from("joueurs").select("id, pseudo, compte, cycliste, coureurs(id, joueur_id, etat, version, lon, lat)").in("id", ids).is("suppression_le", null),
      "Amis et rivaux",
    ) as unknown as Joueur[]
  ).filter((x) => amis.has(x.id) || x.compte === "normal");
  const coureurs = joueurs.flatMap((x) => (Array.isArray(x.coureurs) ? x.coureurs : x.coureurs ? [x.coureurs] : []));
  const etapes = await etapesDe(j, coureurs);
  return joueurs.flatMap((x) => {
    const coureur = coureurs.find((c) => c.joueur_id === x.id);
    const suivi = coureur && suivre(j, coureur, etapes.filter((e) => e.coureur_id === coureur.id), t, null);
    if (!coureur || !suivi) return [];
    return [{ cle: cle(coureur.id), pseudo: x.pseudo, couleur: apparence(j, x.cycliste).couleur, lien: amis.has(x.id) ? ("ami" as const) : ("ligue" as const), ...suivi }];
  });
}

export async function peloton(j: Jeu, joueurId: string, zoneBrute: string | null, t: Minute): Promise<VuePeloton> {
  const z = lireZone(zoneBrute);
  const { max, candidatsMax, margeDeg, zoneMaxDeg } = j.p.peloton;
  // Vue très dézoomée : on n'affiche personne plutôt que 30 points tirés de toute la France.
  if (z.est - z.ouest > zoneMaxDeg || z.nord - z.sud > zoneMaxDeg) return { cyclistes: [] };

  // Candidats d'après leur dernière position enregistrée, dans une zone élargie : un coureur a pu entrer
  // dans la zone visible depuis. Les plus récemment actifs d'abord.
  // Les amis et rivaux (GET /connus) y figurent aussi : l'app ne montre que leur point nommé, même clé.
  const coureurs = verifier(
    await j.db
      .from("coureurs")
      .select("id, joueur_id, etat, version, lon, lat, joueurs!inner(suppression_le)")
      .neq("joueur_id", joueurId)
      .is("joueurs.suppression_le", null)
      .gte("lon", z.ouest - margeDeg)
      .lte("lon", z.est + margeDeg)
      .gte("lat", z.sud - margeDeg)
      .lte("lat", z.nord + margeDeg)
      .order("maj_le", { ascending: false })
      .limit(candidatsMax),
    "Peloton",
  ) as LigneCoureur[];
  const etapes = await etapesDe(j, coureurs);

  const cyclistes: CyclisteAnonyme[] = [];
  for (const coureur of coureurs) {
    if (cyclistes.length >= max) break;
    const suivi = suivre(j, coureur, etapes.filter((e) => e.coureur_id === coureur.id), t, z);
    if (suivi && dans(z, suivi.trace[0].lon, suivi.trace[0].lat)) cyclistes.push({ cle: cle(coureur.id), ...suivi });
  }
  return { cyclistes };
}
