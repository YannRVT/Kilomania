// Stats avancées, export de trace (achetés une fois, phase 23) et partage d'une étape (gratuit).
import type { Minute } from "../moteur/types.ts";
import { charger, ErreurJeu, verifier, type Charge, type Jeu } from "./jeu.ts";
import type { ColEtape, PointTrace } from "./routage.ts";

const JOURS_GRAPHIQUE = 30;
const ETAPES_HISTORIQUE = 100;
const POINTS_PROFIL = 80;

export interface JourStats {
  /** Jour local du joueur, AAAA-MM-JJ. */
  jour: string;
  km: number;
  dplusM: number;
}

export interface EtapeDetaillee {
  id: string;
  arrivee: string;
  distanceM: number;
  dplusM: number;
  cols: { nom: string; categorie: string }[];
  valideLe: string | null;
  termineeLe: string | null;
  /** Temps écoulé entre la validation et l'arrivée (nuits et pauses comprises). */
  dureeMin: number | null;
}

export interface VueStats {
  achete: boolean;
  prix: number;
  pignons: number;
  /** Seulement une fois achetées : km et D+ des étapes terminées, par jour d'arrivée (30 derniers jours). */
  jours: JourStats[] | null;
  /** Seulement une fois achetées : étapes terminées, de la plus récente à la plus ancienne. */
  etapes: EtapeDetaillee[] | null;
}

interface LigneEtape {
  id: string;
  arrivee_nom: string;
  distance_m: number;
  dplus_m: number;
  cols: ColEtape[];
  valide_le: string | null;
  terminee_le: string | null;
}

const minutes = (d: string) => Date.parse(d) / 60_000;

function jourIso(t: Minute, decalageMin: number): string {
  return new Date((t + decalageMin) * 60_000).toISOString().slice(0, 10);
}

async function vueStats(j: Jeu, c: Charge, t: Minute): Promise<VueStats> {
  const e = c.coureur.etat;
  const base = { achete: !!e.statsAvancees, prix: j.p.options.statsAvanceesPrix, pignons: e.pignons };
  if (!e.statsAvancees) return { ...base, jours: null, etapes: null };
  const lignes = verifier(
    await j.db
      .from("etapes")
      .select("id, arrivee_nom, distance_m, dplus_m, cols, valide_le, terminee_le")
      .eq("coureur_id", c.coureur.id)
      .eq("statut", "terminee")
      .order("terminee_le", { ascending: false, nullsFirst: false })
      .limit(ETAPES_HISTORIQUE),
    "Historique détaillé",
  ) as LigneEtape[];

  const jours: JourStats[] = [];
  for (let i = JOURS_GRAPHIQUE - 1; i >= 0; i--) jours.push({ jour: jourIso(t - i * 1440, e.decalageHoraireMin), km: 0, dplusM: 0 });
  const parJour = new Map(jours.map((x) => [x.jour, x]));
  for (const l of lignes) {
    const x = l.terminee_le && parJour.get(jourIso(minutes(l.terminee_le), e.decalageHoraireMin));
    if (!x) continue;
    x.km = Math.round((x.km + l.distance_m / 1000) * 10) / 10;
    x.dplusM += Math.round(l.dplus_m);
  }

  return {
    ...base,
    jours,
    etapes: lignes.map((l) => ({
      id: l.id,
      arrivee: l.arrivee_nom,
      distanceM: Math.round(l.distance_m),
      dplusM: Math.round(l.dplus_m),
      cols: l.cols.map((x) => ({ nom: x.nom, categorie: x.categorie })),
      valideLe: l.valide_le && new Date(l.valide_le).toISOString(),
      termineeLe: l.terminee_le && new Date(l.terminee_le).toISOString(),
      dureeMin: l.valide_le && l.terminee_le ? Math.round(minutes(l.terminee_le) - minutes(l.valide_le)) : null,
    })),
  };
}

/** GET /stats */
export async function stats(j: Jeu, joueurId: string, t: Minute): Promise<VueStats> {
  return vueStats(j, await charger(j, joueurId, t), t);
}

async function etapeDuJoueur(j: Jeu, c: Charge, etapeId: string, colonnes: string) {
  const ligne = verifier(
    await j.db.from("etapes").select(colonnes).eq("id", etapeId).eq("coureur_id", c.coureur.id).in("statut", ["terminee", "en_cours"]).maybeSingle(),
    "Étape",
  );
  if (!ligne) throw new ErreurJeu(404, "etape_inconnue", "Cette étape n'est pas une de tes étapes roulées.");
  return ligne as unknown as Record<string, unknown>;
}

/** Fichier téléchargeable (GPX), renvoyé tel quel par le serveur HTTP. */
export class Fichier {
  readonly nom: string;
  readonly type: string;
  readonly contenu: string;
  constructor(nom: string, type: string, contenu: string) {
    this.nom = nom;
    this.type = type;
    this.contenu = contenu;
  }
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** GET /etapes/:id/gpx : trace de l'étape au format GPX 1.1, réservée aux stats avancées. */
export async function exporterGpx(j: Jeu, joueurId: string, etapeId: string, t: Minute): Promise<Fichier> {
  const c = await charger(j, joueurId, t);
  if (!c.coureur.etat.statsAvancees)
    throw new ErreurJeu(402, "option", `L'export de trace fait partie des stats avancées (${j.p.options.statsAvanceesPrix} pignons).`);
  const l = await etapeDuJoueur(j, c, etapeId, "arrivee_nom, points, valide_le");
  const nom = `Kilomania — ${l.arrivee_nom as string}`;
  const pts = (l.points as PointTrace[]).map(([lon, lat, ele]) => `      <trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${Math.round(ele)}</ele></trkpt>`);
  const contenu = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<gpx version="1.1" creator="Kilomania" xmlns="http://www.topografix.com/GPX/1/1">`,
    `  <metadata><name>${xml(nom)}</name>${l.valide_le ? `<time>${new Date(l.valide_le as string).toISOString()}</time>` : ""}</metadata>`,
    `  <trk>`,
    `    <name>${xml(nom)}</name>`,
    `    <trkseg>`,
    ...pts,
    `    </trkseg>`,
    `  </trk>`,
    `</gpx>`,
    ``,
  ].join("\n");
  const fichier = (l.arrivee_nom as string).normalize("NFD").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "etape";
  return new Fichier(`kilomania-${fichier}.gpx`, "application/gpx+xml", contenu);
}

export interface VuePartage {
  pseudo: string;
  couleur: string;
  arrivee: string;
  distanceM: number;
  dplusM: number;
  cols: { nom: string; categorie: string }[];
  termineeLe: string | null;
  /** Profil altimétrique simplifié : [distance (m), altitude (m)]. */
  profil: [number, number][];
}

/** GET /etapes/:id/partage : de quoi dessiner le visuel de l'étape (gratuit). */
export async function partage(j: Jeu, joueurId: string, etapeId: string, t: Minute): Promise<VuePartage> {
  const c = await charger(j, joueurId, t);
  const l = await etapeDuJoueur(j, c, etapeId, "arrivee_nom, distance_m, dplus_m, cols, points, terminee_le");
  const points = l.points as PointTrace[];
  const pas = Math.max(1, Math.ceil(points.length / POINTS_PROFIL));
  const profil = points.filter((_, i) => i % pas === 0 || i === points.length - 1).map(([, , ele, d]) => [Math.round(d), Math.round(ele)] as [number, number]);
  return {
    pseudo: c.joueur.pseudo,
    couleur: c.joueur.apparence.couleur,
    arrivee: l.arrivee_nom as string,
    distanceM: Math.round(l.distance_m as number),
    dplusM: Math.round(l.dplus_m as number),
    cols: (l.cols as ColEtape[]).map((x) => ({ nom: x.nom, categorie: x.categorie })),
    termineeLe: l.terminee_le ? new Date(l.terminee_le as string).toISOString() : null,
    profil,
  };
}
