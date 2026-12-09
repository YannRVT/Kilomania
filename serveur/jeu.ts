// Service de jeu : vérifie les intentions du joueur, avance le coureur jusqu'à « maintenant »
// avec le moteur (simulation paresseuse), persiste l'état et renvoie la chronologie à animer.
import type { SupabaseClient } from "@supabase/supabase-js";
import { neigeA, type Meteo, type SourceMeteo } from "../moteur/meteo.ts";
import { alertesMeteo, appliquer, avancer, chronologie, nouveauCoureur, transactionsDeDepart, type Action, type AlerteMeteo, type Contexte, type Refus } from "../moteur/moteur.ts";
import { EMPLACEMENTS, type Parametres } from "../moteur/parametres.ts";
import { DIFFICULTES, intituleDefi, type TypeDefi } from "../moteur/defis.ts";
import { nomBadge, type Famille, type Progression as ProgressionBadge } from "../moteur/badges.ts";
import { fileMax, vitessePlat, xpCumulee } from "../moteur/regles.ts";
import type { EtatCoureur, Evenement, Itineraire, Minute, Segment, Statut, Transaction } from "../moteur/types.ts";
import { regionDe } from "./regions.ts";
import { noterSemaines } from "./classements.ts";
import { destinationsFerry, segmentFerry, traversee, type Traversee } from "./ferry.ts";
import { changerMaillot, maillotsPortables, vueProfils, type VueProfilCoureur } from "./profils.ts";
import { misesEnAvant } from "./premiere-semaine.ts";
import {
  assembler,
  decouper,
  distanceM,
  HorsCouverture,
  Inaccessible,
  lambert93,
  tracer,
  type CalculEtape,
  type ColEtape,
  type LonLat,
  type Point,
  type PointTrace,
} from "./routage.ts";

/** Point zéro des routes de France, sur le parvis de Notre-Dame. */
export const POINT_ZERO: Point = { lon: 2.348787, lat: 48.853402 };
const VILLE_DEPART = "75056";

/** Précisions d'une erreur : refus du moteur (attente, pignons manquants), consentement en attente, suppression demandée. */
type DetailsErreur = { attenteMin?: number; manque?: number; emailParent?: string; effacementLe?: string };

export class ErreurJeu extends Error {
  readonly statut: number;
  readonly code: string;
  readonly details: DetailsErreur;
  constructor(statut: number, code: string, message: string, details: DetailsErreur = {}) {
    super(message);
    this.statut = statut;
    this.code = code;
    this.details = details;
  }
}

export interface Jeu {
  db: SupabaseClient;
  p: Parametres;
  urlRouteur: string;
  /** Météo générée, partagée par tous les joueurs (graine du serveur). */
  meteo: SourceMeteo;
  /** Altitudes du terrain (BD ALTI locale, voir altitudes.ts). */
  altitudes: (points: LonLat[]) => number[];
}

export interface LigneCoureur {
  id: string;
  joueur_id: string;
  etat: EtatCoureur;
  version: number;
  lon: number;
  lat: number;
}

export interface LigneEtape {
  id: string;
  coureur_id: string;
  statut: "apercu" | "en_cours" | "en_file" | "terminee" | "abandonnee";
  rang: number | null;
  mode: "remplacer" | "file";
  base_id: string | null;
  pivot_m: number | null;
  variante: string | null;
  depart_lon: number;
  depart_lat: number;
  arrivee_code: string | null;
  arrivee_nom: string;
  arrivee_lon: number;
  arrivee_lat: number;
  distance_m: number;
  dplus_m: number;
  points: PointTrace[];
  itineraire: Itineraire;
  cols: ColEtape[];
  duree_estimee_min: number;
  debut_distance_m: number | null;
  cree_le: string;
}

export const ctx = (j: Jeu): Contexte => ({ p: j.p, meteo: j.meteo });
export const iso = (t: Minute) => new Date(t * 60_000).toISOString();

export function verifier<T>(r: { data: T; error: { message: string; code?: string } | null }, quoi: string): T {
  if (r.error) throw new Error(`${quoi} : ${r.error.message}`);
  return r.data;
}

// ---------------------------------------------------------------------------
// Joueur

/** Nom affiché des gains de col et de ville, tiré des étapes du coureur (en cours et en file). */
export function libelles(c: Charge): Map<string, string> {
  const m = new Map<string, string>();
  for (const e of [c.etape, ...c.file]) {
    if (!e) continue;
    for (const col of e.cols) m.set(col.id, col.nom);
    if (e.arrivee_code) m.set(e.arrivee_code, e.arrivee_nom);
  }
  return m;
}

export async function enregistrerTransactions(j: Jeu, coureurId: string, tx: Transaction[], noms = new Map<string, string>()) {
  if (tx.length === 0) return;
  // Badge : nom du col tiré de l'étape, sinon nom calculé (région, palier…).
  const libelle = (x: Transaction) =>
    !x.detail
      ? null
      : x.motif === "defi"
        ? x.detail
        : (noms.get(x.detail) ?? (x.motif === "badge" && !x.detail.startsWith("col:") ? nomBadge(x.detail, j.p) : null));
  verifier(
    await j.db.from("transactions").insert(
      tx.map((x) => ({
        coureur_id: coureurId,
        t: x.t,
        motif: x.motif,
        montant: x.montant,
        detail: x.detail ?? null,
        libelle: libelle(x),
      })),
    ),
    "Journal des pignons",
  );
}

// ---------------------------------------------------------------------------
// Coureur : chargement paresseux jusqu'à « maintenant »

/** Choix de création du cycliste : purement visuel, le moteur ne le lit jamais (mêmes stats pour tous). */
export interface Cycliste {
  genre: "homme" | "femme";
  prenom: string;
  maillot: string;
  velo: string;
  /** Cosmétiques portés (phase 22) : identifiants du catalogue, absents tant qu'aucun n'est porté. */
  casque?: string;
  trace?: string;
}

export type Unites = "km" | "mi";

export interface VueJoueur {
  pseudo: string;
  compte: "normal" | "jeune" | "attente_consentement";
  /** Unités d'affichage des distances et des vitesses (réglage, phase 24). */
  unites: Unites;
  /** Null pour les joueurs inscrits avant la phase 9. */
  cycliste: Cycliste | null;
  /** Couleur du maillot (point du coureur sur la carte), nom du vélo, couleur du casque (contour du point)
   * et de la trace parcourue, tirés des paramètres. */
  apparence: Apparence;
  /** Première grande direction (roubaix, normandie, morvan), null tant qu'elle n'est pas choisie. */
  direction: string | null;
}

/** Peloton anonyme (GET /peloton, voir peloton.ts). */
export interface CyclisteAnonyme {
  /** Clé stable tant que le serveur tourne, sans lien calculable avec le joueur. */
  cle: string;
  niveau: number;
  etape: { arrivee: string; distanceM: number; parcouruM: number } | null;
  /** Badges débloqués dans la semaine, du plus récent au plus ancien (3 au plus). */
  badges: { nom: string }[];
  /** Positions de maintenant à `peloton.dureeMin`, toutes les `peloton.pasMin` minutes. */
  trace: { t: string; lon: number; lat: number }[];
}

/** Ami ou membre du groupe de ligue : montré avec son pseudo et son maillot (phase 16). */
export interface CyclisteConnu extends CyclisteAnonyme {
  pseudo: string;
  /** Couleur du maillot. */
  couleur: string;
  lien: "ami" | "ligue";
}

export interface VuePeloton {
  cyclistes: CyclisteAnonyme[];
}

/** GET /connus : amis (où qu'ils soient) et membres du groupe de ligue ; jamais un compte « jeune » qui n'est pas un ami. */
export interface VueConnus {
  connus: CyclisteConnu[];
}

/** Palmarès (GET /palmares, voir palmares.ts). */
export interface VuePalmares {
  /** Du plus récent au plus ancien. */
  badges: { id: string; famille: Famille; nom: string; pignons: number; le: string }[];
  /** Régions traversées, par code INSEE : « or » quand toutes les préfectures sont visitées. */
  regions: Record<string, "visitee" | "or">;
  /** Une par famille ; total null quand la famille n'a pas de fin (cols). */
  collections: { famille: Famille; nom: string; obtenus: number; total: number | null }[];
  /** Prochains badges, du plus proche au plus lointain. */
  prochains: ProgressionBadge[];
}

export const TRANCHES = ["moins15", "15a17", "18plus"] as const;

/** Ce que l'écran d'inscription propose (GET /inscription). */
export interface OptionsInscription {
  maillots: { id: string; nom: string; couleur: string }[];
  velos: { id: string; nom: string }[];
  tranches: typeof TRANCHES;
}

/** Réponse de POST /joueur : l'état du jeu, ou l'attente de l'accord parental (moins de 15 ans). */
export type ResultatInscription = VueEtat | { compte: "attente_consentement"; emailParent: string };

const COULEUR_PAR_DEFAUT = "#d1242f";

export interface Apparence {
  couleur: string;
  velo: string | null;
  casque: string | null;
  trace: string | null;
}

export function apparence(j: Jeu, c: Cycliste | null): Apparence {
  const { maillots, velos } = j.p.inscription;
  const profils = Object.values(j.p.profilsCoureur).map((x) => x.maillot);
  const cosmetique = (id: string | undefined) => j.p.cosmetiques.find((x) => x.id === id);
  return {
    couleur: [...maillots, ...profils].find((m) => m.id === c?.maillot)?.couleur ?? cosmetique(c?.maillot)?.couleur ?? COULEUR_PAR_DEFAUT,
    velo: velos.find((v) => v.id === c?.velo)?.nom ?? cosmetique(c?.velo)?.nom ?? null,
    casque: cosmetique(c?.casque)?.couleur ?? null,
    trace: cosmetique(c?.trace)?.couleur ?? null,
  };
}

/** « parent@exemple.fr » → « p•••@exemple.fr » : de quoi reconnaître l'adresse sans l'afficher en clair. */
export function masquerEmail(email: string): string {
  const [nom, domaine] = email.split("@");
  return `${nom.slice(0, 1)}•••@${domaine}`;
}

export interface Charge {
  joueur: VueJoueur;
  coureur: LigneCoureur;
  etape: LigneEtape | null;
  /** Étapes en attente, dans l'ordre : chacune part de l'arrivée de la précédente. */
  file: LigneEtape[];
}

async function lire(j: Jeu, joueurId: string): Promise<Charge> {
  const joueur = verifier(
    await j.db
      .from("joueurs")
      .select("pseudo, compte, unites, suppression_le, cycliste, direction, cree_le, coureurs(id, joueur_id, etat, version, lon, lat), consentements(email_parent)")
      .eq("id", joueurId)
      .maybeSingle(),
    "Lecture du joueur",
  ) as
    | (Omit<VueJoueur, "apparence"> & { suppression_le: string | null; cree_le: string; coureurs: LigneCoureur | LigneCoureur[] | null; consentements: { email_parent: string } | { email_parent: string }[] | null })
    | null;
  const coureur = Array.isArray(joueur?.coureurs) ? joueur.coureurs[0] : joueur?.coureurs;
  if (joueur?.compte === "attente_consentement") {
    const demande = Array.isArray(joueur.consentements) ? joueur.consentements[0] : joueur.consentements;
    throw new ErreurJeu(403, "attente_consentement", "Ton compte attend l'accord de ton parent : il a reçu un e-mail.", {
      emailParent: demande ? masquerEmail(demande.email_parent) : undefined,
    });
  }
  if (joueur?.suppression_le) {
    const effacement = Date.parse(joueur.suppression_le) + j.p.compte.suppressionDelaiJours * 86_400_000;
    throw new ErreurJeu(410, "suppression_demandee", "Ton compte sera supprimé. Tu peux encore annuler.", { effacementLe: new Date(effacement).toISOString() });
  }
  if (!joueur || !coureur) throw new ErreurJeu(404, "sans_joueur", "Choisis d'abord un pseudo.");
  // Coureur qui a roulé avant le marquage des régions sur les étapes : la région où il se trouve compte
  // comme traversée. Un nouveau coureur part d'une carte vierge : ses régions viennent de ses étapes.
  if (coureur.etat.regionsTraversees === undefined) {
    const region = coureur.etat.distanceM > 0 ? regionDe([coureur.lon, coureur.lat]) : null;
    coureur.etat = { ...coureur.etat, regionsTraversees: region ? [region] : [] };
  }
  // Coureur d'avant la phase 12 : sa première semaine compte depuis l'inscription.
  if (coureur.etat.debut === undefined) coureur.etat = { ...coureur.etat, debut: Math.floor(Date.parse(joueur.cree_le) / 60_000) };
  const lignes = verifier(
    await j.db
      .from("etapes")
      .select("*")
      .eq("coureur_id", coureur.id)
      .in("statut", ["en_cours", "en_file"])
      .order("rang", { ascending: true, nullsFirst: true }),
    "Lecture des étapes",
  ) as LigneEtape[];
  return {
    joueur: {
      pseudo: joueur.pseudo,
      compte: joueur.compte,
      unites: joueur.unites,
      cycliste: joueur.cycliste,
      apparence: apparence(j, joueur.cycliste),
      direction: joueur.direction ?? null,
    },
    coureur,
    etape: lignes.find((l) => l.statut === "en_cours") ?? null,
    file: lignes.filter((l) => l.statut === "en_file"),
  };
}

/** Avance le coureur jusqu'à t et persiste (verrou optimiste, une seconde tentative si conflit). */
export async function charger(j: Jeu, joueurId: string, t: Minute): Promise<Charge> {
  for (let essai = 0; essai < 3; essai++) {
    const c = await lire(j, joueurId);
    if (t <= c.coureur.etat.t) return c;
    const r = avancer(c.coureur.etat, t, ctx(j));
    const ok = await persister(j, c, r.etat, r.evenements, r.transactions);
    if (ok) return ok;
  }
  throw new ErreurJeu(409, "conflit", "Le coureur a été modifié en même temps. Réessaie.");
}

/** Écrit le nouvel état ; clôt l'étape en cours si le coureur est arrivé. Null si conflit de version. */
interface Passage {
  fin: LigneEtape;
  suivante: LigneEtape | null;
  distanceM: number;
  t: Minute;
}

/**
 * Charge après avoir avancé le coureur jusqu'à `etat`, en mémoire : aux arrivées de l'intervalle,
 * l'étape se termine et la suivante de la file démarre là. Rien n'est écrit.
 */
/** Joueur fictif : `apresAvance` le recopie sans le lire (calculs sur les coureurs des autres). */
const SANS_JOUEUR: Charge["joueur"] = { pseudo: "", compte: "normal", unites: "km", cycliste: null, apparence: { couleur: "", velo: null, casque: null, trace: null }, direction: null };

/**
 * Avance en mémoire, sans rien écrire, des coureurs d'autres joueurs jusqu'à `tFin` (étapes et file comprises) :
 * ligues et classements calculent ce qu'ils ont roulé même si leur joueur n'a pas ouvert l'app.
 */
export async function avancerCoureurs(j: Jeu, coureurs: LigneCoureur[], tFin: Minute): Promise<Map<string, EtatCoureur>> {
  const etats = new Map<string, EtatCoureur>();
  if (!coureurs.length) return etats;
  const etapes = verifier(
    await j.db.from("etapes").select("*").in("coureur_id", coureurs.map((c) => c.id)).in("statut", ["en_cours", "en_file"]),
    "Étapes des coureurs",
  ) as LigneEtape[];
  for (const coureur of coureurs) {
    const siennes = etapes.filter((e) => e.coureur_id === coureur.id);
    let c: Charge = {
      joueur: SANS_JOUEUR,
      coureur,
      etape: siennes.find((e) => e.statut === "en_cours") ?? null,
      file: siennes.filter((e) => e.statut === "en_file").sort((a, b) => (a.rang ?? 0) - (b.rang ?? 0)),
    };
    // Pas d'une heure : assez court pour enchaîner les étapes de la file.
    while (c.coureur.etat.t < tFin) {
      const r = avancer(c.coureur.etat, Math.min(tFin, c.coureur.etat.t + 60), ctx(j));
      c = apresAvance(c, r.etat, r.evenements).charge;
    }
    etats.set(coureur.joueur_id, c.coureur.etat);
  }
  return etats;
}

export function apresAvance(c: Charge, etat: EtatCoureur, evenements: Evenement[]): { charge: Charge; passages: Passage[] } {
  let { lon, lat } = c.coureur;
  let etape = c.etape;
  const file = [...c.file];
  const passages: Passage[] = [];
  for (const ev of evenements) {
    if (ev.type !== "arrivee" || !etape || ev.itineraire !== etape.id) continue;
    const suivante = file.shift() ?? null;
    passages.push({ fin: etape, suivante, distanceM: ev.distanceM, t: ev.t });
    // Arrêté au bout du tracé (le point routier le plus proche de la ville) : toujours sur le tracé.
    [lon, lat] = etape.points.at(-1)!;
    etape = suivante && { ...suivante, statut: "en_cours", rang: null, debut_distance_m: ev.distanceM };
  }
  return { charge: { joueur: c.joueur, coureur: { ...c.coureur, etat, lon, lat }, etape, file }, passages };
}

async function persister(
  j: Jeu,
  c: Charge,
  etat: EtatCoureur,
  evenements: Evenement[],
  transactions: Transaction[],
): Promise<Charge | null> {
  const { charge, passages } = apresAvance(c, etat, evenements);
  const { lon, lat } = charge.coureur;
  const maj = verifier(
    await j.db
      .from("coureurs")
      .update({ etat, version: c.coureur.version + 1, lon, lat, maj_le: new Date().toISOString() })
      .eq("id", c.coureur.id)
      .eq("version", c.coureur.version)
      .select("id"),
    "Écriture du coureur",
  );
  if (!maj?.length) return null;
  await enregistrerTransactions(j, c.coureur.id, transactions, libelles(c));
  await noterSemaines(j, c.coureur.joueur_id, c.coureur.id, etat);
  for (const p of passages) {
    verifier(await j.db.from("etapes").update({ statut: "terminee", terminee_le: iso(p.t) }).eq("id", p.fin.id), "Clôture de l'étape");
    if (p.suivante)
      verifier(
        await j.db
          .from("etapes")
          .update({ statut: "en_cours", rang: null, debut_distance_m: p.distanceM, valide_le: iso(p.t) })
          .eq("id", p.suivante.id),
        "Départ de l'étape suivante",
      );
  }
  return { ...charge, coureur: { ...charge.coureur, version: c.coureur.version + 1 } };
}

/**
 * Position sur le tracé à une distance donnée depuis le départ de l'étape, mesurée comme le moteur
 * (cumul des segments) : le coureur est toujours sur le tracé.
 */
export function positionSurTrace(points: PointTrace[], d: number): LonLat {
  if (points.length === 0) return [0, 0];
  for (let i = 0; i < points.length; i++) {
    const b = points[i];
    if (d > b[3]) continue;
    // Plusieurs points à la même distance (traversée en ferry, sans km) : le dernier, sur l'autre rive.
    if (d === b[3] && points[i + 1]?.[3] === b[3]) continue;
    if (i === 0 || d === b[3]) return [b[0], b[1]];
    const a = points[i - 1];
    const f = (d - a[3]) / (b[3] - a[3]);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }
  const z = points[points.length - 1];
  return [z[0], z[1]];
}

export function position(c: Charge): Point {
  const { etat } = c.coureur;
  if (c.etape && etat.itineraire?.id === c.etape.id) {
    const d = parcouruSurEtape(c.etape, etat);
    const [lon, lat] = positionSurTrace(c.etape.points, d);
    return { lon, lat };
  }
  return { lon: c.coureur.lon, lat: c.coureur.lat };
}

/** Distance parcourue sur l'étape, d'après les segments du moteur (même mesure que la distance annoncée). */
export function parcouruSurEtape(etape: LigneEtape, etat: EtatCoureur): number {
  return Math.max(0, Math.min(etape.distance_m, etat.distanceM - (etape.debut_distance_m ?? etat.distanceM)));
}

// ---------------------------------------------------------------------------
// Météo

/** Météo affichée. `neige` : il neige à l'altitude du coureur. */
export interface VueMeteo {
  ventKmh: number;
  /** Direction vers laquelle souffle le vent, en degrés (0 = nord, 90 = est). */
  ventVersDeg: number;
  pluie: boolean;
  neige: boolean;
  temperatureC: number;
}

/**
 * Lieu où le moteur lit la météo du coureur : le segment en cours (coordonnées Lambert-93 en km),
 * sinon le point `repli` (coureur à l'arrêt hors itinéraire). Même lieu que le moteur : même météo.
 */
function lieuMeteo(etat: EtatCoureur, repli: LonLat): { x: number; y: number; altitude: number } {
  const segs = etat.itineraire?.segments;
  if (segs?.length) {
    const s = segs[Math.min(etat.segIndex, segs.length - 1)];
    return { x: s.x, y: s.y, altitude: s.altitude };
  }
  return { ...lambert93(repli), altitude: 0 };
}

function meteoDuCoureur(j: Jeu, etat: EtatCoureur, repli: LonLat): VueMeteo {
  const l = lieuMeteo(etat, repli);
  const m: Meteo = j.meteo(l.x, l.y, etat.t);
  return {
    ventKmh: Math.round(m.ventKmh),
    ventVersDeg: Math.round(m.ventVersDeg) % 360,
    pluie: m.pluie,
    neige: neigeA(m, l.altitude, j.p),
    temperatureC: Math.round(m.temperatureC),
  };
}

export interface PrevisionHeure {
  t: string;
  /** Distance parcourue sur l'étape à cette heure (null : l'étape n'a pas encore commencé). */
  parcouruM: number | null;
  statut: Statut;
  meteo: VueMeteo;
}

export interface ColFermeApercu {
  id: string;
  nom: string;
  /** Heure prévue d'arrivée au pied du col, fermé à ce moment-là. */
  arretPrevu: string;
}

/**
 * Rejoue le moteur sur l'étape `id` : météo prévue heure par heure (la même que celle qui sera
 * constatée, le générateur étant déterministe), arrivée prévue et cols trouvés fermés en chemin.
 */
function simulerEtape(j: Jeu, etat: EtatCoureur, it: Itineraire, cols: ColEtape[], arrivee: LonLat) {
  const { id } = it;
  const longueurM = it.segments.reduce((a, sg) => a + sg.longueurM, 0);
  const horizon = etat.t + j.p.etapes.dureeEstimeeMaxH * 60;
  const prevision: PrevisionHeure[] = [];
  const colsFermes: ColFermeApercu[] = [];
  let fin: Minute | null = null;
  let e = etat;
  for (let k = 1; e.t < horizon && (k <= j.p.meteo.previsionH || fin === null); k++) {
    const r = avancer(e, Math.min(horizon, etat.t + k * 60), ctx(j));
    for (const x of r.evenements) {
      if (x.type === "arrivee" && x.itineraire === id) fin = x.t;
      if (x.type === "colFerme" && x.itineraire === id && !colsFermes.some((c) => c.id === x.id))
        colsFermes.push({ id: x.id, nom: cols.find((c) => c.id === x.id)?.nom ?? "Col", arretPrevu: iso(x.t) });
    }
    e = r.etat;
    if (k <= j.p.meteo.previsionH && e.t === etat.t + k * 60)
      prevision.push({ t: iso(e.t), parcouruM: fin !== null ? Math.round(longueurM) : parcouruSur(e, id), statut: e.statut, meteo: meteoDuCoureur(j, e, arrivee) });
  }
  return { fin, prevision, colsFermes };
}

/** Distance parcourue sur l'itinéraire `id` en cours (null s'il n'a pas encore commencé). */
function parcouruSur(e: EtatCoureur, id: string): number | null {
  if (e.itineraire?.id !== id) return null;
  let d = e.segOffsetM;
  for (let i = 0; i < e.segIndex; i++) d += e.itineraire.segments[i].longueurM;
  return Math.round(d);
}

/** Une seule simulation pour toutes les étapes demandées (étape en cours et file) : minute d'arrivée de chacune. */
function arriveesPrevues(j: Jeu, etat: EtatCoureur, ids: string[]): Map<string, Minute> {
  const horizon = etat.t + j.p.etapes.dureeEstimeeMaxH * 60;
  const res = new Map<string, Minute>();
  let e = etat;
  while (res.size < ids.length && e.t < horizon) {
    const r = avancer(e, Math.min(horizon, e.t + 360), ctx(j));
    for (const x of r.evenements) if (x.type === "arrivee" && ids.includes(x.itineraire)) res.set(x.itineraire, x.t);
    e = r.etat;
  }
  return res;
}

/** Événement rare annoncé sur une étape (phase 17). */
export interface VueAlerte {
  type: "tempete" | "canicule";
  /** Début prévu sur l'étape. */
  t: string;
  /** Distance parcourue sur l'étape à ce moment ; null si l'étape n'a pas encore commencé (en file). */
  parcouruM: number | null;
  texte: string;
}

/** « Tempête prévue sur ta route vers 15 h 20 » : heure locale du joueur. */
export function texteAlerte(type: VueAlerte["type"], t: Minute, decalageHoraireMin: number): string {
  const local = new Date((t + decalageHoraireMin) * 60_000);
  const heure = `${local.getUTCHours()} h ${String(local.getUTCMinutes()).padStart(2, "0")}`;
  return `${type === "tempete" ? "Tempête" : "Canicule"} prévue sur ta route vers ${heure}`;
}

/** Alertes d'un itinéraire, distances ramenées au début de l'étape (`parcouruAuDebut` : déjà parcouru sur elle à etat.t). */
function vuesAlertes(etat: EtatCoureur, alertes: AlerteMeteo[], id: string, parcouruAuDebut: number | null): VueAlerte[] {
  return alertes
    .filter((a) => a.itineraire === id)
    .map((a) => ({
      type: a.type,
      t: iso(a.t),
      parcouruM: parcouruAuDebut === null ? null : Math.round(parcouruAuDebut + a.distanceM - etat.distanceM),
      texte: texteAlerte(a.type, a.t, etat.decalageHoraireMin),
    }));
}

export interface VueEtat {
  maintenant: string;
  joueur: VueJoueur;
  coureur: {
    statut: Statut;
    energie: number;
    estomac: number;
    /** Énergie d'une barre encore à diffuser (%). */
    barreRestante: number;
    musette: { gel: number; barre: number };
    vitesseKmh: number;
    position: Point;
    distanceTotaleM: number;
    pignons: number;
    niveau: number;
    /** Météo actuelle à la position du coureur. */
    meteo: VueMeteo;
    /** Col fermé par la neige devant lequel le coureur attend (statut « neige »). */
    colFerme: { id: string; nom: string } | null;
  };
  /** Tempête ou canicule sur l'étape en cours dans les prochaines heures, si le joueur ne fait rien. */
  alertes: VueAlerte[];
  etape: null | {
    id: string;
    arrivee: { code: string | null; nom: string; lon: number; lat: number };
    distanceM: number;
    dplusM: number;
    parcouruM: number;
    points: PointTrace[];
    cols: ColEtape[];
    /** Traversée en ferry en tête d'étape (instantanée, sans km) ; null sinon. */
    ferry: { depart: string; arrivee: string } | null;
    arriveePrevue: string | null;
  };
  /** Étapes en file, dans l'ordre ; chacune part de l'arrivée de la précédente. */
  file: {
    id: string;
    arrivee: { code: string | null; nom: string; lon: number; lat: number };
    distanceM: number;
    dplusM: number;
    points: PointTrace[];
    arriveePrevue: string | null;
  }[];
  progression: Progression;
  /** Derniers gains de cols et de villes, du plus récent au plus ancien. */
  gains: Gain[];
  defis: VueDefis | null;
  /** Taille maximale de la file et attente avant le prochain changement d'itinéraire (0 : possible). */
  itineraire: { fileMax: number; prochainChangementDansMin: number };
  /** Points tous les 5 min : l'app interpole la distance sur le tracé, sans formule de jeu. */
  chronologie: { t: string; parcouruM: number; energie: number; estomac: number; vitesseKmh: number; statut: Statut }[];
  /** Nuit et pause : heures locales en minutes depuis minuit (heure du téléphone). */
  nuit: {
    coucherMin: number;
    reveilMin: number;
    /** Nouveau coucher, appliqué à partir de la nuit suivante. */
    coucherEnAttenteMin: number | null;
    reveilEnAttenteMin: number | null;
    decalageHoraireMin: number;
    /** Minutes avant de pouvoir de nouveau changer l'heure de coucher (0 : possible). */
    prochainReglageDansMin: number;
    finNuitPrevue: string | null;
    formeJusqua: string | null;
    pause: boolean;
    /** Énergie récupérée par heure de pause (%). */
    recupPauseParH: number;
    plage: { debutMin: number; finMin: number; pasMin: number };
  };
  /** Règles du ravito affichées par l'app (prix et effets) : l'app n'en a aucune copie. */
  ravito: {
    estomacCapacite: number;
    digestionParH: number;
    gel: { prix: number; energie: number; estomac: number };
    barre: { prix: number; energie: number; estomac: number; dureeH: number };
  };
  /** Ravito automatique (option, phase 23) : fin (null s'il n'est pas actif) et prix des deux durées. */
  ravitoAuto: { jusqua: string | null; prix24h: number; prix30j: number };
  /** Stats avancées et export de trace achetés (phase 23). */
  statsAvancees: boolean;
}

/** Défis du jour (voir moteur/defis.ts). */
export interface VueDefis {
  /** Jour du joueur, 1 le jour de la création du coureur ; adaptés au niveau 1 la première semaine. */
  debutant: boolean;
  /** Minuit local suivant : les défis non réussis sont alors remplacés. */
  renouvellement: string;
  liste: { intitule: string; difficulte: "facile" | "moyen" | "dur"; progres: number; cible: number; unite: string; pignons: number; reussi: boolean }[];
}

export interface Gain {
  t: string;
  motif: "col" | "ville" | "badge" | "defi";
  montant: number;
  /** Nom du col, de la ville ou du badge. */
  libelle: string | null;
}

/** Progression du coureur : niveau, XP (bornes du niveau en cours), totaux et vitesse sur le plat. */
export interface Progression {
  niveau: number;
  niveauMax: number;
  xp: number;
  /** XP cumulée au début du niveau en cours et à celui du suivant (null au niveau maximal). */
  xpNiveau: number;
  xpNiveauSuivant: number | null;
  vitessePlatKmh: number;
  distanceTotaleM: number;
  dplusTotalM: number;
}

function progression(j: Jeu, e: EtatCoureur): Progression {
  const max = j.p.xp.niveauMax;
  return {
    niveau: e.niveau,
    niveauMax: max,
    xp: Math.floor(e.xp),
    xpNiveau: Math.round(xpCumulee(e.niveau, j.p)),
    xpNiveauSuivant: e.niveau < max ? Math.round(xpCumulee(e.niveau + 1, j.p)) : null,
    vitessePlatKmh: Math.round(vitessePlat(e.niveau, j.p) * 10) / 10,
    distanceTotaleM: Math.round(e.distanceM),
    dplusTotalM: Math.round(e.dplusM),
  };
}

// Assez pour une demi-journée de route : chaque col ou ville peut aussi débloquer un badge ou réussir un défi.
const GAINS_AFFICHES = 30;

async function derniersGains(j: Jeu, c: Charge): Promise<Gain[]> {
  const lignes = verifier(
    await j.db
      .from("transactions")
      .select("t, motif, montant, libelle")
      .eq("coureur_id", c.coureur.id)
      .in("motif", ["col", "ville", "badge", "defi"])
      .order("id", { ascending: false })
      .limit(GAINS_AFFICHES),
    "Derniers gains",
  ) as { t: Minute; motif: Gain["motif"]; montant: number; libelle: string | null }[];
  return lignes.map((l) => ({ ...l, t: iso(l.t) }));
}

async function vueDe(j: Jeu, c: Charge): Promise<VueEtat> {
  return construireVue(j, c, await derniersGains(j, c));
}

const UNITES: Record<TypeDefi, string> = { km: "km", kmAvantMidi: "km", dplus: "m", villes: "villes", cols: "cols" };

function vueDefis(e: EtatCoureur): VueDefis | null {
  const d = e.defis;
  if (!d) return null;
  return {
    debutant: d.debutant,
    renouvellement: iso((d.jour + 1) * 1440 - e.decalageHoraireMin),
    liste: d.liste.map((x, i) => ({
      intitule: intituleDefi(x.type, x.cible),
      difficulte: DIFFICULTES[i],
      progres: Math.min(x.cible, Math.floor(x.progres * 10) / 10),
      cible: x.cible,
      unite: UNITES[x.type],
      pignons: x.pignons,
      reussi: x.reussi,
    })),
  };
}

function construireVue(j: Jeu, c: Charge, gains: Gain[]): VueEtat {
  const { etat } = c.coureur;
  const etape = c.etape && etat.itineraire?.id === c.etape.id ? c.etape : null;
  const points = chronologie(etat, j.p.etapes.chronologieH * 60, ctx(j), j.p.etapes.chronologiePasMin);
  // Vitesse de la minute en cours (même endroit, même pente) : c'est celle qu'on affiche.
  const vitesseActuelle = chronologie(etat, 1, ctx(j), 1)[0]?.vitesseKmh ?? 0;
  const debut = etape?.debut_distance_m ?? etat.distanceM;
  const chrono = [
    { t: etat.t, distanceM: etat.distanceM, energie: etat.energie, estomac: etat.estomac, vitesseKmh: vitesseActuelle, statut: etat.statut },
    ...points,
  ].map((x) => ({
    t: iso(x.t),
    parcouruM: etape ? Math.min(etape.distance_m, Math.max(0, x.distanceM - debut)) : 0,
    energie: Math.round(x.energie * 10) / 10,
    estomac: Math.round(x.estomac * 10) / 10,
    vitesseKmh: Math.round(x.vitesseKmh * 10) / 10,
    statut: x.statut,
  }));
  const arrivees = arriveesPrevues(j, etat, [...(etape ? [etape.id] : []), ...c.file.map((f) => f.id)]);
  const prevue = etape ? (arrivees.get(etape.id) ?? null) : null;
  const d = etat.dernierChangementItineraire;
  const attente = d === null ? 0 : Math.max(0, j.p.itineraire.delaiChangementMin - (etat.t - d));
  const ici = position(c);
  return {
    maintenant: iso(etat.t),
    joueur: c.joueur,
    coureur: {
      statut: etat.statut,
      energie: etat.energie,
      estomac: etat.estomac,
      barreRestante: etat.barres.reduce((a, b) => a + b.restant, 0),
      musette: { ...etat.musette },
      vitesseKmh: chrono[0].vitesseKmh,
      position: ici,
      distanceTotaleM: etat.distanceM,
      pignons: etat.pignons,
      niveau: etat.niveau,
      meteo: meteoDuCoureur(j, etat, [ici.lon, ici.lat]),
      colFerme: etat.colFerme ? { id: etat.colFerme, nom: etape?.cols.find((x) => x.id === etat.colFerme)?.nom ?? "Col" } : null,
    },
    alertes: etape ? vuesAlertes(etat, alertesMeteo(etat, j.p.evenements.alerteHorizonH * 60, ctx(j)), etape.id, parcouruSurEtape(etape, etat)) : [],
    etape: etape && {
      id: etape.id,
      arrivee: { code: etape.arrivee_code, nom: etape.arrivee_nom, lon: etape.arrivee_lon, lat: etape.arrivee_lat },
      distanceM: etape.distance_m,
      dplusM: etape.dplus_m,
      parcouruM: parcouruSurEtape(etape, etat),
      points: etape.points,
      cols: etape.cols,
      /** Traversée en ferry en tête d'étape (instantanée, sans km) ; null sinon. */
      ferry: etape.itineraire.segments[0]?.ferry ?? null,
      arriveePrevue: prevue === null ? null : iso(prevue),
    },
    file: c.file.map((f) => ({
      id: f.id,
      arrivee: { code: f.arrivee_code, nom: f.arrivee_nom, lon: f.arrivee_lon, lat: f.arrivee_lat },
      distanceM: f.distance_m,
      dplusM: Math.round(f.dplus_m),
      points: f.points,
      arriveePrevue: arrivees.has(f.id) ? iso(arrivees.get(f.id)!) : null,
    })),
    itineraire: { fileMax: fileMax(etat.villesVisitees.length, j.p), prochainChangementDansMin: attente },
    progression: progression(j, etat),
    gains,
    defis: vueDefis(etat),
    chronologie: chrono,
    nuit: infosNuit(j, etat),
    ravito: {
      estomacCapacite: j.p.estomac.capacite,
      digestionParH: j.p.estomac.digestionParH,
      gel: { ...j.p.ravito.gel },
      barre: { ...j.p.ravito.barre },
    },
    ravitoAuto: {
      jusqua: c.coureur.etat.ravitoAutoJusqua > c.coureur.etat.t ? iso(c.coureur.etat.ravitoAutoJusqua) : null,
      prix24h: j.p.options.ravitoAuto24hPrix,
      prix30j: j.p.options.ravitoAuto30jPrix,
    },
    statsAvancees: !!c.coureur.etat.statsAvancees,
  };
}

export async function vue(j: Jeu, joueurId: string, t: Minute): Promise<VueEtat> {
  return vueDe(j, await charger(j, joueurId, t));
}

// ---------------------------------------------------------------------------
// Profil

export interface EtapePassee {
  id: string;
  arrivee: string;
  distanceM: number;
  dplusM: number;
  /** Null pour les étapes finies avant que la date soit enregistrée. */
  termineeLe: string | null;
}

export interface VueProfil {
  pseudo: string;
  pignons: number;
  progression: Progression;
  /** Profils Grimpeur, Baroudeur, Aventurier : palier, effet, progression, maillot (phase 18). */
  profils: VueProfilCoureur[];
  /** Maillot porté et maillots disponibles (inscription et profils débloqués). */
  maillot: string | null;
  maillots: { id: string; nom: string; couleur: string }[];
  /** Étapes terminées, de la plus récente à la plus ancienne. */
  etapes: EtapePassee[];
}

const ETAPES_HISTORIQUE = 100;

/** POST /maillot */
export async function choisirMaillot(j: Jeu, joueurId: string, corps: unknown, t: Minute): Promise<VueProfil> {
  const c = await charger(j, joueurId, t);
  await changerMaillot(j, joueurId, corps, c.coureur.etat, c.joueur.cycliste);
  return profil(j, joueurId, t);
}

export async function profil(j: Jeu, joueurId: string, t: Minute): Promise<VueProfil> {
  const c = await charger(j, joueurId, t);
  const lignes = verifier(
    await j.db
      .from("etapes")
      .select("id, arrivee_nom, distance_m, dplus_m, terminee_le")
      .eq("coureur_id", c.coureur.id)
      .eq("statut", "terminee")
      .order("terminee_le", { ascending: false, nullsFirst: false })
      .limit(ETAPES_HISTORIQUE),
    "Historique des étapes",
  ) as { id: string; arrivee_nom: string; distance_m: number; dplus_m: number; terminee_le: string | null }[];
  return {
    pseudo: c.joueur.pseudo,
    pignons: c.coureur.etat.pignons,
    progression: progression(j, c.coureur.etat),
    profils: vueProfils(c.coureur.etat, j.p),
    maillot: c.joueur.cycliste?.maillot ?? null,
    maillots: maillotsPortables(c.coureur.etat, j.p),
    etapes: lignes.map((l) => ({
      id: l.id,
      arrivee: l.arrivee_nom,
      distanceM: Math.round(l.distance_m),
      dplusM: Math.round(l.dplus_m),
      termineeLe: l.terminee_le && new Date(l.terminee_le).toISOString(),
    })),
  };
}

// ---------------------------------------------------------------------------
// Choix d'étape

export async function villesProches(j: Jeu, joueurId: string, t: Minute, mode: Mode = "remplacer") {
  const c = await charger(j, joueurId, t);
  const ici = branchement(j, c, mode).depart;
  const { distanceMinKm, distanceMaxKm, villePopulationMin } = j.p.etapes;
  const villes = verifier(
    await j.db.rpc("villes_autour", {
      lon: ici.lon,
      lat: ici.lat,
      min_m: distanceMinKm * 1000,
      max_m: distanceMaxKm * 1000,
      population_min: villePopulationMin,
    }),
    "Villes autour",
  ) as { code: string; nom: string; population: number; lon: number; lat: number; distance_m: number }[];
  const liste = villes.map((v) => ({
    code: v.code,
    nom: v.nom,
    population: v.population,
    lon: v.lon,
    lat: v.lat,
    distanceKm: Math.round(v.distance_m / 100) / 10,
  }));
  return {
    depart: ici,
    villes: liste,
    misesEnAvant: await misesEnAvant(j, c, t, ici, liste),
    /** Dans un port relié : les ports de l'autre rive, traversée instantanée et sans km. */
    ferry: await destinationsFerry(j, ici),
  };
}

/** Mises en avant du choix d'étape (voir premiere-semaine.ts). */
export interface VueMisesEnAvant {
  /** Jour du joueur, 1 le jour de la création du coureur. */
  jour: number;
  /** Objectifs proches de Paris (première semaine) ; `destination` est le corps à envoyer pour l'aperçu. */
  objectifs: { id: string; nom: string; texte: string; distanceKm: number; destination: { ville: string } | { objectif: string } }[];
  /** Grandes directions proposées (jours 2 à 4, tant qu'aucune n'est choisie). */
  directions: { id: string; nom: string; texte: string; distanceKm: number }[];
  /** Direction choisie : distance restante et villes de la liste qui en rapprochent le plus. */
  direction: { id: string; nom: string; texte: string; distanceKm: number; atteinte: boolean; cap: string[] } | null;
}

type Destination = { ville: string } | { lon: number; lat: number } | { objectif: string };

function lireDestination(corps: unknown): Destination {
  const o = (corps ?? {}) as Record<string, unknown>;
  if (typeof o.ville === "string" && o.ville) return { ville: o.ville };
  if (typeof o.objectif === "string" && o.objectif) return { objectif: o.objectif };
  if (typeof o.lon === "number" && typeof o.lat === "number" && Number.isFinite(o.lon) && Number.isFinite(o.lat))
    return { lon: o.lon, lat: o.lat };
  throw new ErreurJeu(400, "destination", "Indique une ville (code) ou un point (lon, lat).");
}

function lireMode(corps: unknown, c: Charge): Mode {
  const m = (corps as { mode?: unknown } | null)?.mode;
  if (m === undefined) return "remplacer";
  if (m === "remplacer" || m === "file") return m;
  throw new ErreurJeu(400, "mode", "Mode inconnu : « remplacer » ou « file ».");
}

export async function apercu(j: Jeu, joueurId: string, corps: unknown, t: Minute) {
  const dest = lireDestination(corps);
  const c = await charger(j, joueurId, t);
  const mode = lireMode(corps, c);
  const { depart, base, pivotM } = branchement(j, c, mode);
  let arrivee: { code: string | null; nom: string; lon: number; lat: number };
  // Objectif de la première semaine placé sur un point (Champs-Élysées) : il compte comme sa ville,
  // et il échappe à la distance minimale d'une étape.
  const objectif = "objectif" in dest ? j.p.premiereSemaine.objectifs.find((o) => o.id === dest.objectif && "lon" in o) : undefined;
  if ("objectif" in dest) {
    if (!objectif || !("lon" in objectif)) throw new ErreurJeu(404, "objectif_inconnu", "Objectif inconnu.");
    arrivee = { code: objectif.ville, nom: objectif.nom, lon: objectif.lon!, lat: objectif.lat! };
  } else if ("ville" in dest) {
    const v = verifier(
      await j.db.from("villes").select("code, nom").eq("code", dest.ville).maybeSingle(),
      "Lecture de la ville",
    ) as { code: string; nom: string } | null;
    if (!v) throw new ErreurJeu(404, "ville_inconnue", "Ville inconnue.");
    const villeCoord = await coordVille(j, v.code);
    arrivee = { code: v.code, nom: v.nom, lon: villeCoord.lon, lat: villeCoord.lat };
  } else {
    arrivee = { code: null, nom: "Point choisi", lon: dest.lon, lat: dest.lat };
  }
  // Autre rive (Corse) : depuis un port relié, la route commence au port d'arrivée ; la traversée ne compte pas.
  const ferry = await traversee(j, depart, arrivee);
  const debutRoute = ferry ? ferry.arrivee : depart;
  const volOiseau = distanceM([debutRoute.lon, debutRoute.lat], [arrivee.lon, arrivee.lat]);
  const { distanceMinKm, distanceMaxKm } = j.p.etapes;
  if ((volOiseau < distanceMinKm * 1000 && !objectif && !ferry) || volOiseau > distanceMaxKm * 1000)
    throw new ErreurJeu(
      422,
      "hors_rayon",
      `Une étape va de ${distanceMinKm} à ${distanceMaxKm} km à vol d'oiseau (ici ${Math.round(volOiseau / 1000)} km).`,
    );

  const variantes = ferry ? await variantesFerry(j, ferry, arrivee) : await calculerVariantes(j, depart, arrivee);
  const etat = c.coureur.etat;
  // Pour l'estimation, on ignore la limite de changement (elle est vérifiée à la validation).
  const libre: EtatCoureur = { ...etat, dernierChangementItineraire: null };
  const ancien = new Date(Date.now() - 3600_000).toISOString();
  await j.db.from("etapes").delete().eq("coureur_id", c.coureur.id).eq("statut", "apercu").lt("cree_le", ancien);

  const reponses = [];
  for (const brut of variantes) {
    const id = crypto.randomUUID();
    brut.itineraire.id = id;
    const calcul = (mode === "remplacer" && base && pivotM !== null ? raccorder(etat, base, pivotM, brut) : null) ?? brut;
    // Durée estimée : on rejoue le moteur sur une copie de l'état avec cette étape.
    const action: Action =
      mode === "file" && base ? { type: "mettreEnFile", itineraire: calcul.itineraire } : { type: "choisirEtape", itineraire: calcul.itineraire, file: [] };
    const essai = appliquer(libre, action, ctx(j));
    if (essai.refus) throw refusVersErreur(essai.refus);
    const { fin, prevision, colsFermes } = simulerEtape(j, essai.etat, calcul.itineraire, calcul.cols, [arrivee.lon, arrivee.lat]);
    // En file, la durée court depuis l'arrivée de l'étape précédente.
    const debut = mode === "file" && base ? (arriveesPrevues(j, etat, [base.id]).get(base.id) ?? etat.t) : etat.t;
    const dureeMin = fin === null ? j.p.etapes.dureeEstimeeMaxH * 60 : fin - debut;
    verifier(
      await j.db.from("etapes").insert({
        id,
        coureur_id: c.coureur.id,
        statut: "apercu",
        mode,
        base_id: base?.id ?? null,
        pivot_m: mode === "remplacer" ? pivotM : null,
        variante: brut.variante,
        depart_lon: depart.lon,
        depart_lat: depart.lat,
        arrivee_code: arrivee.code,
        arrivee_nom: arrivee.nom,
        arrivee_lon: arrivee.lon,
        arrivee_lat: arrivee.lat,
        // La route seule ; le raccord éventuel est recalculé à la validation, depuis la position du moment.
        distance_m: brut.distanceM,
        dplus_m: brut.dplusM,
        points: brut.points,
        itineraire: brut.itineraire,
        cols: brut.cols,
        duree_estimee_min: dureeMin,
        trace: `SRID=4326;LINESTRING(${brut.points.map((q) => `${q[0]} ${q[1]}`).join(",")})`,
      }),
      "Enregistrement de l'aperçu",
    );
    reponses.push({
      id,
      variante: brut.variante,
      depart,
      arrivee,
      distanceM: calcul.distanceM,
      dplusM: Math.round(calcul.dplusM),
      points: calcul.points,
      cols: calcul.cols,
      dureeEstimeeMin: dureeMin,
      arriveePrevue: fin === null ? null : iso(fin),
      /** Météo heure par heure sur les prochaines heures, là où le coureur sera. */
      prevision,
      /** Cols que le coureur trouvera fermés par la neige : il s'arrêtera au pied jusqu'à leur réouverture. */
      colsFermes,
      /** Traversée en ferry (instantanée, sans km) en tête d'étape ; null sinon. */
      ferry: brut.itineraire.segments[0]?.ferry ?? null,
      /** Tempête ou canicule sur l'étape, annoncées avant de la valider. */
      alertes: vuesAlertes(
        essai.etat,
        alertesMeteo(essai.etat, j.p.etapes.dureeEstimeeMaxH * 60, ctx(j)),
        calcul.itineraire.id,
        essai.etat.itineraire?.id === calcul.itineraire.id ? parcouruSur(essai.etat, calcul.itineraire.id) : null,
      ),
    });
  }
  // La première variante (la plus courte) au premier niveau, comme avant les variantes.
  return { ...reponses[0], mode, variantes: reponses };
}

export async function coordVille(j: Jeu, code: string): Promise<Point> {
  const r = verifier(await j.db.rpc("ville_coord", { code_ville: code }), "Position de la ville") as Point[];
  if (!r[0]) throw new ErreurJeu(404, "ville_inconnue", "Ville inconnue.");
  return r[0];
}

/**
 * Étape avec traversée : la route (ses variantes) depuis le port d'arrivée, précédée du segment de ferry.
 * Destination = le port lui-même : aucune route, la traversée seule.
 */
async function variantesFerry(j: Jeu, t: Traversee, arrivee: { code: string | null; lon: number; lat: number }) {
  const routes =
    distanceM([t.arrivee.lon, t.arrivee.lat], [arrivee.lon, arrivee.lat]) < j.p.etapes.segmentM
      ? [{ points: [] as PointTrace[], distanceM: 0, dplusM: 0, itineraire: { id: "brouillon", segments: [] as Segment[] }, cols: [] as ColEtape[], variante: "le plus court" }]
      : await calculerVariantes(j, t.arrivee, arrivee);
  return routes.map((r) => {
    const alt = r.points[0]?.[2] ?? 0;
    const traversee = segmentFerry(t, alt);
    // Sans route, la ville d'arrivée est atteinte au bout de la traversée.
    if (!r.itineraire.segments.length && arrivee.code !== null) traversee.ville = arrivee.code;
    const depart: PointTrace = [t.depart.lon, t.depart.lat, alt, 0];
    const quai: PointTrace = [t.arrivee.lon, t.arrivee.lat, alt, 0];
    return {
      ...r,
      points: [depart, ...(r.points.length ? r.points : [quai])],
      itineraire: { ...r.itineraire, segments: [traversee, ...r.itineraire.segments] },
    };
  });
}

/** Calcule les variantes d'une étape : « le plus court », et « le plus montagneux » s'il grimpe nettement plus. */
async function calculerVariantes(
  j: Jeu,
  depart: Point,
  arrivee: { code: string | null; lon: number; lat: number },
): Promise<(CalculEtape & { variante: string })[]> {
  let traces;
  try {
    traces = await tracer(j.urlRouteur, depart, arrivee, j.p.etapes.variantesMax);
  } catch (e) {
    if (e instanceof Inaccessible) throw new ErreurJeu(422, "inaccessible", "Cette destination est inaccessible à vélo.");
    throw new ErreurJeu(503, "routeur", "Le calcul d'itinéraire est indisponible. Réessaie dans un instant.");
  }
  if (traces[0].accroches[1] > j.p.etapes.ecartAccrocheMaxM)
    throw new ErreurJeu(422, "inaccessible", "Cette destination est inaccessible à vélo : aucune route cyclable à proximité.");
  const calculs = await Promise.all(traces.map((tr) => calculerEtape(j, tr.coordonnees, arrivee.code)));
  const court = calculs.reduce((a, b) => (b.distanceM < a.distanceM ? b : a));
  const montagneux = calculs.reduce((a, b) => (b.dplusM > a.dplusM ? b : a));
  const { varianteDplusMinPct, varianteDplusMinM } = j.p.etapes;
  const variantes = [{ ...court, variante: "le plus court" }];
  if (
    montagneux !== court &&
    montagneux.dplusM >= court.dplusM * (1 + varianteDplusMinPct / 100) &&
    montagneux.dplusM - court.dplusM >= varianteDplusMinM
  )
    variantes.push({ ...montagneux, variante: "le plus montagneux" });
  return variantes;
}

async function calculerEtape(j: Jeu, coordonnees: LonLat[], codeArrivee: string | null): Promise<CalculEtape> {
  const { points, longueurs } = decouper(coordonnees, j.p.etapes.segmentM);
  let alt: number[];
  try {
    alt = j.altitudes(points);
  } catch (e) {
    if (!(e instanceof HorsCouverture)) throw e;
    console.error(e.message);
    throw new ErreurJeu(503, "altitude", "Les altitudes de cette zone ne sont pas disponibles sur le serveur.");
  }
  const brouillon = assembler("brouillon", points, longueurs, alt, codeArrivee, [], j.p);
  const noms = await Promise.all(
    brouillon.cols.map(async (col) => {
      const [lat, lon] = col.id.slice(4).split(",").map(Number);
      const v = verifier(await j.db.rpc("ville_proche", { lon, lat }), "Ville proche") as { nom: string }[];
      return v[0] ? `Côte de ${v[0].nom}` : "Côte";
    }),
  );
  return assembler("brouillon", points, longueurs, alt, codeArrivee, noms, j.p);
}

// ---------------------------------------------------------------------------
// Branchement : d'où part une nouvelle étape

type Mode = "remplacer" | "file";

interface Branchement {
  depart: Point;
  /** Étape sur laquelle on se branche : l'étape en cours (remplacer) ou la dernière de la file. */
  base: LigneEtape | null;
  /** Remplacer en roulant : distance sur l'étape en cours où le nouvel itinéraire bifurque. */
  pivotM: number | null;
}

function branchement(j: Jeu, c: Charge, mode: Mode): Branchement {
  const etat = c.coureur.etat;
  if (mode === "file") {
    const base = c.file.at(-1) ?? c.etape;
    if (!base) return { depart: position(c), base: null, pivotM: null };
    const max = fileMax(etat.villesVisitees.length, j.p);
    if (c.etape && c.file.length >= max)
      throw new ErreurJeu(409, "file", `File pleine : ${max} étapes au maximum. Retire une étape pour en ajouter une autre.`);
    const [lon, lat] = base.points.at(-1)!;
    return { depart: { lon, lat }, base, pivotM: null };
  }
  if (!c.etape) return { depart: position(c), base: null, pivotM: null };
  // Le coureur roule pendant que le joueur regarde l'aperçu : on bifurque un peu plus loin sur sa route,
  // au premier point du tracé qu'il n'aura pas dépassé dans `bifurcationMin` minutes.
  const dans = avancer(etat, etat.t + j.p.etapes.bifurcationMin, ctx(j)).etat;
  const plusLoin = Math.min(c.etape.distance_m, dans.distanceM - (c.etape.debut_distance_m ?? etat.distanceM));
  const pts = c.etape.points;
  const k = Math.max(etat.segIndex + 1, pts.findIndex((q) => q[3] >= plusLoin - 1e-6));
  const q = pts[Math.min(k, pts.length - 1)];
  return { depart: { lon: q[0], lat: q[1] }, base: c.etape, pivotM: q[3] };
}

/**
 * Itinéraire complet d'une étape qui remplace l'étape en cours en roulant : le morceau de route actuelle
 * entre le coureur et la bifurcation, puis la nouvelle route. Null si le coureur a dépassé la bifurcation.
 */
function raccorder(etat: EtatCoureur, base: LigneEtape, pivotM: number, calcul: CalculEtape): CalculEtape | null {
  const pts = base.points;
  const k = pts.findIndex((q) => Math.abs(q[3] - pivotM) < 1e-6);
  if (k < 0 || etat.itineraire?.id !== base.id || etat.segIndex >= k) return null;
  const segs = base.itineraire.segments.slice(etat.segIndex, k).map((sg) => ({ ...sg }));
  segs[0].longueurM -= etat.segOffsetM;
  const debut = pts[etat.segIndex][3] + etat.segOffsetM;
  const [lon0, lat0] = positionSurTrace(pts, debut);
  const raccord: PointTrace[] = [[lon0, lat0, pts[etat.segIndex][2], 0]];
  for (let i = etat.segIndex + 1; i <= k; i++) raccord.push([pts[i][0], pts[i][1], pts[i][2], pts[i][3] - debut]);
  // Longueur exacte du raccord = somme des segments du moteur (distance annoncée = distance parcourue).
  const l = segs.reduce((a, sg) => a + sg.longueurM, 0);
  raccord[raccord.length - 1][3] = l;
  let dplus = 0;
  for (let i = 1; i < raccord.length; i++) dplus += Math.max(0, raccord[i][2] - raccord[i - 1][2]);
  return {
    ...calcul,
    points: [...raccord, ...calcul.points.slice(1).map((q): PointTrace => [q[0], q[1], q[2], q[3] + l])],
    distanceM: l + calcul.distanceM,
    dplusM: dplus + calcul.dplusM,
    itineraire: { id: calcul.itineraire.id, segments: [...segs, ...calcul.itineraire.segments] },
    cols: calcul.cols.map((col) => ({ ...col, sommetM: col.sommetM + Math.round(l) })),
  };
}

export async function valider(j: Jeu, joueurId: string, etapeId: string, t: Minute) {
  const c = await charger(j, joueurId, t);
  const e = verifier(
    await j.db.from("etapes").select("*").eq("id", etapeId).eq("coureur_id", c.coureur.id).maybeSingle(),
    "Lecture de l'aperçu",
  ) as LigneEtape | null;
  if (!e) throw new ErreurJeu(404, "etape_inconnue", "Étape introuvable.");
  if (e.statut !== "apercu") throw new ErreurJeu(409, "deja_validee", "Cette étape a déjà été validée.");
  const etat = c.coureur.etat;
  const perime = () => new ErreurJeu(409, "apercu_perime", "Ton coureur a avancé depuis l'aperçu : recalcule l'étape.");
  const brut: CalculEtape = {
    points: e.points,
    distanceM: e.distance_m,
    dplusM: e.dplus_m,
    itineraire: e.itineraire,
    cols: e.cols,
  };
  const ici = position(c);

  if (e.mode === "file" && e.base_id) {
    // L'étape doit toujours partir de la fin de la chaîne : rien n'a changé dans la file entre-temps.
    const base = c.file.at(-1) ?? c.etape;
    if (base?.id !== e.base_id) throw perime();
    const r = appliquer(etat, { type: "mettreEnFile", itineraire: e.itineraire }, ctx(j));
    if (r.refus) throw refusVersErreur(r.refus);
    await ecrireCoureur(j, c, r.etat, ici, r.transactions);
    const rang = (c.file.at(-1)?.rang ?? 0) + 1;
    verifier(await j.db.from("etapes").update({ statut: "en_file", rang }).eq("id", e.id), "Mise en file");
    return vue(j, joueurId, t);
  }

  let calcul = brut;
  if (e.base_id) {
    if (c.etape?.id !== e.base_id || e.pivot_m === null) throw perime();
    calcul = raccorder(etat, c.etape, Number(e.pivot_m), brut) ?? (() => { throw perime(); })();
  } else if (distanceM([ici.lon, ici.lat], [e.depart_lon, e.depart_lat]) > 200) throw perime();

  // Changer l'étape en cours vide la file : les étapes suivantes partaient de l'ancienne arrivée.
  const r = appliquer(etat, { type: "choisirEtape", itineraire: calcul.itineraire, file: [] }, ctx(j));
  if (r.refus) throw refusVersErreur(r.refus);
  await ecrireCoureur(j, c, r.etat, ici, r.transactions);
  const abandon = [...(c.etape ? [c.etape.id] : []), ...c.file.map((f) => f.id)];
  if (abandon.length)
    verifier(await j.db.from("etapes").update({ statut: "abandonnee", rang: null }).in("id", abandon), "Abandon des étapes");
  verifier(
    await j.db
      .from("etapes")
      .update({
        statut: "en_cours",
        debut_distance_m: etat.distanceM,
        valide_le: iso(t),
        distance_m: calcul.distanceM,
        dplus_m: calcul.dplusM,
        points: calcul.points,
        itineraire: calcul.itineraire,
        cols: calcul.cols,
        depart_lon: ici.lon,
        depart_lat: ici.lat,
      })
      .eq("id", e.id),
    "Validation de l'étape",
  );
  return vue(j, joueurId, t);
}

/** Retire une étape de la file, et celles qui la suivent (elles partaient de son arrivée). */
export async function retirer(j: Jeu, joueurId: string, etapeId: string, t: Minute) {
  const c = await charger(j, joueurId, t);
  const i = c.file.findIndex((f) => f.id === etapeId);
  if (i < 0) {
    if (c.etape?.id === etapeId)
      throw new ErreurJeu(409, "etape_en_cours", "C'est l'étape en cours : choisis plutôt une autre étape pour la remplacer.");
    throw new ErreurJeu(404, "etape_inconnue", "Cette étape n'est pas dans ta file.");
  }
  const garde = c.file.slice(0, i);
  const r = appliquer(c.coureur.etat, { type: "remplacerFile", file: garde.map((f) => f.itineraire) }, ctx(j));
  if (r.refus) throw refusVersErreur(r.refus);
  await ecrireCoureur(j, c, r.etat, position(c), r.transactions);
  verifier(
    await j.db.from("etapes").update({ statut: "abandonnee", rang: null }).in("id", c.file.slice(i).map((f) => f.id)),
    "Retrait de la file",
  );
  return vue(j, joueurId, t);
}

// ---------------------------------------------------------------------------
// Ravito : manger et acheter

/** Écrit l'état du coureur si personne ne l'a modifié entre-temps, puis ses transactions. */
export async function ecrireCoureur(j: Jeu, c: Charge, etat: EtatCoureur, ici: Point, transactions: Transaction[]) {
  const maj = verifier(
    await j.db
      .from("coureurs")
      .update({ etat, version: c.coureur.version + 1, lon: ici.lon, lat: ici.lat, maj_le: new Date().toISOString() })
      .eq("id", c.coureur.id)
      .eq("version", c.coureur.version)
      .select("id"),
    "Écriture du coureur",
  );
  if (!maj?.length) throw new ErreurJeu(409, "conflit", "Le coureur a été modifié en même temps. Réessaie.");
  await enregistrerTransactions(j, c.coureur.id, transactions, libelles(c));
  await noterSemaines(j, c.coureur.joueur_id, c.coureur.id, etat);
}

function refusVersErreur(r: Refus): ErreurJeu {
  const details = { attenteMin: r.attenteMin, manque: r.manque };
  return new ErreurJeu(r.code === "pignons" ? 402 : 409, r.code, r.message, details);
}

const ALIMENTS = ["gel", "barre"] as const;
const QUANTITE_MAX = 20;

function lireAction(corps: unknown): Action {
  const b = (corps ?? {}) as { type?: unknown; aliment?: unknown; quantite?: unknown; minutes?: unknown; decalageMin?: unknown; emplacement?: unknown; id?: unknown; duree?: unknown };
  switch (b.type) {
    case "acheterStats":
      return { type: "acheterStats" };
    case "acheterRavitoAuto": {
      const duree = (["24h", "30j"] as const).find((d) => d === b.duree);
      if (!duree) throw new ErreurJeu(400, "duree", "Durée du ravito automatique : 24h ou 30j.");
      return { type: "acheterRavitoAuto", duree };
    }
    case "acheterCosmetique": {
      if (typeof b.id !== "string") throw new ErreurJeu(400, "cosmetique", "Cosmétique manquant.");
      return { type: "acheterCosmetique", id: b.id };
    }
    case "acheterEquipement": {
      const emplacement = EMPLACEMENTS.find((x) => x === b.emplacement);
      if (!emplacement) throw new ErreurJeu(400, "emplacement", "Emplacement d'équipement inconnu.");
      return { type: "acheterEquipement", emplacement };
    }
    case "manger":
    case "acheterRavito": {
      const aliment = ALIMENTS.find((a) => a === b.aliment);
      if (!aliment) throw new ErreurJeu(400, "aliment", "Aliment inconnu : « gel » ou « barre ».");
      if (b.type === "manger") return { type: "manger", aliment };
      const q = b.quantite ?? 1;
      if (typeof q !== "number" || !Number.isInteger(q) || q < 1 || q > QUANTITE_MAX)
        throw new ErreurJeu(400, "quantite", `La quantité va de 1 à ${QUANTITE_MAX}.`);
      return { type: "acheterRavito", aliment, quantite: q };
    }
    case "reglerCoucher":
      if (typeof b.minutes !== "number") throw new ErreurJeu(400, "coucher", "Heure de coucher manquante.");
      return { type: "reglerCoucher", minutes: b.minutes };
    case "reglerFuseau":
      if (typeof b.decalageMin !== "number") throw new ErreurJeu(400, "fuseau", "Fuseau horaire manquant.");
      return { type: "reglerFuseau", decalageMin: b.decalageMin };
    case "reveiller":
    case "pause":
    case "reprendre":
      return { type: b.type };
  }
  throw new ErreurJeu(400, "action", "Action inconnue.");
}

/** Manger ou acheter du ravito : le moteur décide, le serveur enregistre. */
export async function agir(j: Jeu, joueurId: string, corps: unknown, t: Minute): Promise<VueEtat> {
  const action = lireAction(corps);
  const c = await charger(j, joueurId, t);
  const r = appliquer(c.coureur.etat, action, ctx(j));
  if (r.refus) throw refusVersErreur(r.refus);
  const ici = position(c);
  await ecrireCoureur(j, c, r.etat, ici, r.transactions);
  return vueDe(j, { ...c, coureur: { ...c.coureur, etat: r.etat, version: c.coureur.version + 1 } });
}

// ---------------------------------------------------------------------------
// Nuit

function infosNuit(j: Jeu, e: EtatCoureur): VueEtat["nuit"] {
  const duree = j.p.nuit.dureeH * 60;
  const reveil = (m: number) => (m + duree) % 1440;
  // Le moteur refuse un deuxième réglage le même jour ; on donne l'attente sans l'appliquer.
  const essai = appliquer(e, { type: "reglerCoucher", minutes: e.coucherMin }, ctx(j));
  return {
    coucherMin: e.coucherMin,
    reveilMin: reveil(e.coucherMin),
    coucherEnAttenteMin: e.coucherEnAttente,
    reveilEnAttenteMin: e.coucherEnAttente === null ? null : reveil(e.coucherEnAttente),
    decalageHoraireMin: e.decalageHoraireMin,
    prochainReglageDansMin: essai.refus?.code === "coucher_du_jour" ? (essai.refus.attenteMin ?? 0) : 0,
    finNuitPrevue: e.statut === "nuit" && e.finNuitPrevue !== null ? iso(e.finNuitPrevue) : null,
    formeJusqua: e.formeJusqua > e.t ? iso(e.formeJusqua) : null,
    pause: e.pause,
    recupPauseParH: j.p.energie.recupJourParH,
    plage: { debutMin: 20 * 60, finMin: 2 * 60, pasMin: 30 },
  };
}
