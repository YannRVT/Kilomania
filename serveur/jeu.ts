// Service de jeu : vérifie les intentions du joueur, avance le coureur jusqu'à « maintenant »
// avec le moteur (simulation paresseuse), persiste l'état et renvoie la chronologie à animer.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SourceMeteo } from "../moteur/meteo.ts";
import { appliquer, avancer, chronologie, nouveauCoureur, transactionsDeDepart, type Action, type Contexte, type Refus } from "../moteur/moteur.ts";
import type { Parametres } from "../moteur/parametres.ts";
import type { EtatCoureur, Evenement, Itineraire, Minute, Statut, Transaction } from "../moteur/types.ts";
import {
  altitudes,
  assembler,
  decouper,
  distanceM,
  Inaccessible,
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

export class ErreurJeu extends Error {
  readonly statut: number;
  readonly code: string;
  /** Précisions d'un refus du moteur : attente avant de manger, pignons manquants. */
  readonly details: { attenteMin?: number; manque?: number };
  constructor(statut: number, code: string, message: string, details: { attenteMin?: number; manque?: number } = {}) {
    super(message);
    this.statut = statut;
    this.code = code;
    this.details = details;
  }
}

/** Phase 2 : pas encore de météo, le temps est neutre partout. */
export const meteoNeutre: SourceMeteo = () => ({ ventKmh: 0, ventVersDeg: 0, pluie: false, temperatureC: 15 });

export interface Jeu {
  db: SupabaseClient;
  p: Parametres;
  urlRouteur: string;
}

interface LigneCoureur {
  id: string;
  joueur_id: string;
  etat: EtatCoureur;
  version: number;
  lon: number;
  lat: number;
}

interface LigneEtape {
  id: string;
  coureur_id: string;
  statut: "apercu" | "en_cours" | "terminee" | "abandonnee";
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

const ctx = (j: Jeu): Contexte => ({ p: j.p, meteo: meteoNeutre });
const iso = (t: Minute) => new Date(t * 60_000).toISOString();

function verifier<T>(r: { data: T; error: { message: string; code?: string } | null }, quoi: string): T {
  if (r.error) throw new Error(`${quoi} : ${r.error.message}`);
  return r.data;
}

// ---------------------------------------------------------------------------
// Joueur

const FORMAT_PSEUDO = /^[\p{L}\p{N}_.-]{3,20}$/u;

export async function creerJoueur(j: Jeu, joueurId: string, pseudoBrut: unknown, decalageHoraireMin: number, t: Minute) {
  const pseudo = typeof pseudoBrut === "string" ? pseudoBrut.trim() : "";
  if (!FORMAT_PSEUDO.test(pseudo))
    throw new ErreurJeu(400, "pseudo_invalide", "Ton pseudo doit faire 3 à 20 caractères : lettres, chiffres, « _ », « . » ou « - ».");
  const deja = verifier(await j.db.from("joueurs").select("id").eq("id", joueurId).maybeSingle(), "Lecture du joueur");
  if (deja) throw new ErreurJeu(409, "deja_inscrit", "Tu as déjà un coureur.");
  const ins = await j.db.from("joueurs").insert({ id: joueurId, pseudo });
  if (ins.error?.code === "23505")
    throw new ErreurJeu(409, "pseudo_pris", `Le pseudo « ${pseudo} » est déjà pris. Choisis-en un autre.`);
  if (ins.error?.code === "23514") throw new ErreurJeu(400, "pseudo_invalide", "Ce pseudo n'est pas valide.");
  verifier(ins, "Création du joueur");
  const etat = nouveauCoureur(t, j.p, decalageHoraireMin);
  const coureur = verifier(
    await j.db
      .from("coureurs")
      .insert({ joueur_id: joueurId, etat, lon: POINT_ZERO.lon, lat: POINT_ZERO.lat })
      .select("id")
      .single(),
    "Création du coureur",
  );
  await enregistrerTransactions(j, coureur!.id, transactionsDeDepart(etat));
  return vue(j, joueurId, t);
}

async function enregistrerTransactions(j: Jeu, coureurId: string, tx: Transaction[]) {
  if (tx.length === 0) return;
  verifier(
    await j.db.from("transactions").insert(
      tx.map((x) => ({ coureur_id: coureurId, t: x.t, motif: x.motif, montant: x.montant, detail: x.detail ?? null })),
    ),
    "Journal des pignons",
  );
}

// ---------------------------------------------------------------------------
// Coureur : chargement paresseux jusqu'à « maintenant »

interface Charge {
  pseudo: string;
  coureur: LigneCoureur;
  etape: LigneEtape | null;
}

async function lire(j: Jeu, joueurId: string): Promise<Charge> {
  const joueur = verifier(
    await j.db.from("joueurs").select("pseudo, coureurs(id, joueur_id, etat, version, lon, lat)").eq("id", joueurId).maybeSingle(),
    "Lecture du joueur",
  ) as { pseudo: string; coureurs: LigneCoureur | LigneCoureur[] | null } | null;
  const coureur = Array.isArray(joueur?.coureurs) ? joueur.coureurs[0] : joueur?.coureurs;
  if (!joueur || !coureur) throw new ErreurJeu(404, "sans_joueur", "Choisis d'abord un pseudo.");
  const etape = verifier(
    await j.db.from("etapes").select("*").eq("coureur_id", coureur.id).eq("statut", "en_cours").maybeSingle(),
    "Lecture de l'étape",
  ) as LigneEtape | null;
  return { pseudo: joueur.pseudo, coureur, etape };
}

/** Avance le coureur jusqu'à t et persiste (verrou optimiste, une seconde tentative si conflit). */
async function charger(j: Jeu, joueurId: string, t: Minute): Promise<Charge> {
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
async function persister(
  j: Jeu,
  c: Charge,
  etat: EtatCoureur,
  evenements: Evenement[],
  transactions: Transaction[],
): Promise<Charge | null> {
  let { lon, lat } = c.coureur;
  let etape = c.etape;
  const arrivee = etape && evenements.some((e) => e.type === "arrivee" && e.itineraire === etape!.id);
  if (etape && arrivee) {
    // Arrêté au bout du tracé (le point routier le plus proche de la ville) : toujours sur le tracé.
    [lon, lat] = etape.points.at(-1)!;
  }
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
  await enregistrerTransactions(j, c.coureur.id, transactions);
  if (etape && arrivee) {
    verifier(await j.db.from("etapes").update({ statut: "terminee" }).eq("id", etape.id), "Clôture de l'étape");
    etape = null;
  }
  return { pseudo: c.pseudo, coureur: { ...c.coureur, etat, version: c.coureur.version + 1, lon, lat }, etape };
}

/**
 * Position sur le tracé à une distance donnée depuis le départ de l'étape, mesurée comme le moteur
 * (cumul des segments) : le coureur est toujours sur le tracé.
 */
export function positionSurTrace(points: PointTrace[], d: number): LonLat {
  if (d <= points[0][3]) return [points[0][0], points[0][1]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (d <= b[3]) {
      const f = b[3] > a[3] ? (d - a[3]) / (b[3] - a[3]) : 0;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
  }
  const z = points.at(-1)!;
  return [z[0], z[1]];
}

function position(c: Charge): Point {
  const { etat } = c.coureur;
  if (c.etape && etat.itineraire?.id === c.etape.id) {
    const d = parcouruSurEtape(c.etape, etat);
    const [lon, lat] = positionSurTrace(c.etape.points, d);
    return { lon, lat };
  }
  return { lon: c.coureur.lon, lat: c.coureur.lat };
}

/** Distance parcourue sur l'étape, d'après les segments du moteur (même mesure que la distance annoncée). */
function parcouruSurEtape(etape: LigneEtape, etat: EtatCoureur): number {
  return Math.max(0, Math.min(etape.distance_m, etat.distanceM - (etape.debut_distance_m ?? etat.distanceM)));
}

/** Simule jusqu'à l'arrivée de l'itinéraire `id` ; renvoie la minute d'arrivée ou null au-delà de l'horizon. */
function arriveePrevue(j: Jeu, etat: EtatCoureur, id: string): Minute | null {
  const horizon = etat.t + j.p.etapes.dureeEstimeeMaxH * 60;
  let arrivee: Minute | null = null;
  let e = etat;
  while (arrivee === null && e.t < horizon) {
    const r = avancer(e, Math.min(horizon, e.t + 360), ctx(j));
    arrivee = r.evenements.find((x) => x.type === "arrivee" && x.itineraire === id)?.t ?? null;
    e = r.etat;
  }
  return arrivee;
}

export interface VueEtat {
  maintenant: string;
  joueur: { pseudo: string };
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
  };
  etape: null | {
    id: string;
    arrivee: { code: string | null; nom: string; lon: number; lat: number };
    distanceM: number;
    dplusM: number;
    parcouruM: number;
    points: PointTrace[];
    cols: ColEtape[];
    arriveePrevue: string | null;
  };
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
}

function construireVue(j: Jeu, c: Charge): VueEtat {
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
  const prevue = etape ? arriveePrevue(j, etat, etape.id) : null;
  return {
    maintenant: iso(etat.t),
    joueur: { pseudo: c.pseudo },
    coureur: {
      statut: etat.statut,
      energie: etat.energie,
      estomac: etat.estomac,
      barreRestante: etat.barres.reduce((a, b) => a + b.restant, 0),
      musette: { ...etat.musette },
      vitesseKmh: chrono[0].vitesseKmh,
      position: position(c),
      distanceTotaleM: etat.distanceM,
      pignons: etat.pignons,
      niveau: etat.niveau,
    },
    etape: etape && {
      id: etape.id,
      arrivee: { code: etape.arrivee_code, nom: etape.arrivee_nom, lon: etape.arrivee_lon, lat: etape.arrivee_lat },
      distanceM: etape.distance_m,
      dplusM: etape.dplus_m,
      parcouruM: parcouruSurEtape(etape, etat),
      points: etape.points,
      cols: etape.cols,
      arriveePrevue: prevue === null ? null : iso(prevue),
    },
    chronologie: chrono,
    nuit: infosNuit(j, etat),
    ravito: { estomacCapacite: j.p.estomac.capacite, digestionParH: j.p.estomac.digestionParH, gel: { ...j.p.ravito.gel }, barre: { ...j.p.ravito.barre } },
  };
}

export async function vue(j: Jeu, joueurId: string, t: Minute): Promise<VueEtat> {
  return construireVue(j, await charger(j, joueurId, t));
}

// ---------------------------------------------------------------------------
// Choix d'étape

export async function villesProches(j: Jeu, joueurId: string, t: Minute) {
  const c = await charger(j, joueurId, t);
  const ici = position(c);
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
  return {
    depart: ici,
    villes: villes.map((v) => ({
      code: v.code,
      nom: v.nom,
      population: v.population,
      lon: v.lon,
      lat: v.lat,
      distanceKm: Math.round(v.distance_m / 100) / 10,
    })),
  };
}

type Destination = { ville: string } | { lon: number; lat: number };

function lireDestination(corps: unknown): Destination {
  const o = (corps ?? {}) as Record<string, unknown>;
  if (typeof o.ville === "string" && o.ville) return { ville: o.ville };
  if (typeof o.lon === "number" && typeof o.lat === "number" && Number.isFinite(o.lon) && Number.isFinite(o.lat))
    return { lon: o.lon, lat: o.lat };
  throw new ErreurJeu(400, "destination", "Indique une ville (code) ou un point (lon, lat).");
}

export async function apercu(j: Jeu, joueurId: string, corps: unknown, t: Minute) {
  const dest = lireDestination(corps);
  const c = await charger(j, joueurId, t);
  const depart = position(c);
  let arrivee: { code: string | null; nom: string; lon: number; lat: number };
  if ("ville" in dest) {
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
  const volOiseau = distanceM([depart.lon, depart.lat], [arrivee.lon, arrivee.lat]);
  const { distanceMinKm, distanceMaxKm } = j.p.etapes;
  if (volOiseau < distanceMinKm * 1000 || volOiseau > distanceMaxKm * 1000)
    throw new ErreurJeu(
      422,
      "hors_rayon",
      `Une étape va de ${distanceMinKm} à ${distanceMaxKm} km à vol d'oiseau (ici ${Math.round(volOiseau / 1000)} km).`,
    );

  const calcul = await calculerEtape(j, depart, arrivee);
  // Durée estimée : on rejoue le moteur sur une copie de l'état avec cette étape.
  const id = crypto.randomUUID();
  calcul.itineraire.id = id;
  const essai = appliquer(c.coureur.etat, { type: "choisirEtape", itineraire: calcul.itineraire }, ctx(j));
  if (essai.refus) throw new ErreurJeu(409, essai.refus.code, essai.refus.message);
  const fin = arriveePrevue(j, essai.etat, id);
  const etat = c.coureur.etat;
  const dureeMin = fin === null ? j.p.etapes.dureeEstimeeMaxH * 60 : fin - etat.t;

  const ancien = new Date(Date.now() - 3600_000).toISOString();
  await j.db.from("etapes").delete().eq("coureur_id", c.coureur.id).eq("statut", "apercu").lt("cree_le", ancien);
  verifier(
    await j.db.from("etapes").insert({
      id,
      coureur_id: c.coureur.id,
      statut: "apercu",
      depart_lon: depart.lon,
      depart_lat: depart.lat,
      arrivee_code: arrivee.code,
      arrivee_nom: arrivee.nom,
      arrivee_lon: arrivee.lon,
      arrivee_lat: arrivee.lat,
      distance_m: calcul.distanceM,
      dplus_m: calcul.dplusM,
      points: calcul.points,
      itineraire: calcul.itineraire,
      cols: calcul.cols,
      duree_estimee_min: dureeMin,
      trace: `SRID=4326;LINESTRING(${calcul.points.map((q) => `${q[0]} ${q[1]}`).join(",")})`,
    }),
    "Enregistrement de l'aperçu",
  );
  return {
    id,
    depart,
    arrivee,
    distanceM: calcul.distanceM,
    dplusM: Math.round(calcul.dplusM),
    points: calcul.points,
    cols: calcul.cols,
    dureeEstimeeMin: dureeMin,
    arriveePrevue: fin === null ? null : iso(fin),
  };
}

async function coordVille(j: Jeu, code: string): Promise<Point> {
  const r = verifier(await j.db.rpc("ville_coord", { code_ville: code }), "Position de la ville") as Point[];
  if (!r[0]) throw new ErreurJeu(404, "ville_inconnue", "Ville inconnue.");
  return r[0];
}

async function calculerEtape(
  j: Jeu,
  depart: Point,
  arrivee: { code: string | null; lon: number; lat: number },
): Promise<CalculEtape> {
  let trace;
  try {
    trace = await tracer(j.urlRouteur, depart, arrivee);
  } catch (e) {
    if (e instanceof Inaccessible) throw new ErreurJeu(422, "inaccessible", "Cette destination est inaccessible à vélo.");
    throw new ErreurJeu(503, "routeur", "Le calcul d'itinéraire est indisponible. Réessaie dans un instant.");
  }
  if (trace.accroches[1] > j.p.etapes.ecartAccrocheMaxM)
    throw new ErreurJeu(422, "inaccessible", "Cette destination est inaccessible à vélo : aucune route cyclable à proximité.");
  const { points, longueurs } = decouper(trace.coordonnees, j.p.etapes.segmentM);
  let alt: number[];
  try {
    alt = await altitudes(points);
  } catch {
    throw new ErreurJeu(503, "altitude", "Le service d'altitude de l'IGN est indisponible. Réessaie dans un instant.");
  }
  const brouillon = assembler("brouillon", points, longueurs, alt, arrivee.code ?? "point", [], j.p);
  const noms = await Promise.all(
    brouillon.cols.map(async (col) => {
      const [lat, lon] = col.id.slice(4).split(",").map(Number);
      const v = verifier(await j.db.rpc("ville_proche", { lon, lat }), "Ville proche") as { nom: string }[];
      return v[0] ? `Côte de ${v[0].nom}` : "Côte";
    }),
  );
  return assembler("brouillon", points, longueurs, alt, arrivee.code ?? "point", noms, j.p);
}

export async function valider(j: Jeu, joueurId: string, etapeId: string, t: Minute) {
  const c = await charger(j, joueurId, t);
  const e = verifier(
    await j.db.from("etapes").select("*").eq("id", etapeId).eq("coureur_id", c.coureur.id).maybeSingle(),
    "Lecture de l'aperçu",
  ) as LigneEtape | null;
  if (!e) throw new ErreurJeu(404, "etape_inconnue", "Étape introuvable.");
  if (e.statut !== "apercu") throw new ErreurJeu(409, "deja_validee", "Cette étape a déjà été validée.");
  const ici = position(c);
  if (distanceM([ici.lon, ici.lat], [e.depart_lon, e.depart_lat]) > 200)
    throw new ErreurJeu(409, "apercu_perime", "Ton coureur a avancé depuis l'aperçu : recalcule l'étape.");
  const r = appliquer(c.coureur.etat, { type: "choisirEtape", itineraire: e.itineraire }, ctx(j));
  if (r.refus) throw refusVersErreur(r.refus);
  await ecrireCoureur(j, c, r.etat, ici, r.transactions);
  if (c.etape)
    verifier(await j.db.from("etapes").update({ statut: "abandonnee" }).eq("id", c.etape.id), "Abandon de l'étape");
  verifier(
    await j.db
      .from("etapes")
      .update({ statut: "en_cours", debut_distance_m: c.coureur.etat.distanceM, valide_le: new Date(t * 60_000).toISOString() })
      .eq("id", e.id),
    "Validation de l'étape",
  );
  return vue(j, joueurId, t);
}

// ---------------------------------------------------------------------------
// Ravito : manger et acheter

/** Écrit l'état du coureur si personne ne l'a modifié entre-temps, puis ses transactions. */
async function ecrireCoureur(j: Jeu, c: Charge, etat: EtatCoureur, ici: Point, transactions: Transaction[]) {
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
  await enregistrerTransactions(j, c.coureur.id, transactions);
}

function refusVersErreur(r: Refus): ErreurJeu {
  const details = { attenteMin: r.attenteMin, manque: r.manque };
  return new ErreurJeu(r.code === "pignons" ? 402 : 409, r.code, r.message, details);
}

const ALIMENTS = ["gel", "barre"] as const;
const QUANTITE_MAX = 20;

function lireAction(corps: unknown): Action {
  const b = (corps ?? {}) as { type?: unknown; aliment?: unknown; quantite?: unknown; minutes?: unknown; decalageMin?: unknown };
  switch (b.type) {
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
  return construireVue(j, { ...c, coureur: { ...c.coureur, etat: r.etat, version: c.coureur.version + 1 } });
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
