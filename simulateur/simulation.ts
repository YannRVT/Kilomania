// Rejoue N jours de jeu pour un profil de joueur. Le joueur simulé n'agit qu'à ses heures
// de session, exactement comme un vrai joueur : avancer jusqu'à « maintenant », puis actions.
import { entre, generateur, hacher } from "../moteur/alea.ts";
import { creerMeteo, facteurVent, type SourceMeteo } from "../moteur/meteo.ts";
import {
  appliquer,
  avancer,
  nouveauCoureur,
  crediterLigue,
  transactionsDeDepart,
  type Action,
  type Aliment,
  minuteLocale,
  type Contexte,
} from "../moteur/moteur.ts";
import { EMPLACEMENTS, type Emplacement, type Parametres } from "../moteur/parametres.ts";
import {
  baisseConsoEquipement,
  bonusVitesseEquipement,
  consoParMetre,
  fileMax,
  multiplicateurConso,
  vitessePlat,
} from "../moteur/regles.ts";
import type { EtatCoureur, Evenement, Instantane, Itineraire, Minute, Statut, Transaction } from "../moteur/types.ts";
import { recompenseMoyenne } from "../moteur/ligues.ts";
import { creerMonde, fin, type Monde, type Point } from "./monde.ts";

export type NomProfil = "passif" | "actif" | "acheteur" | "meteo";
export const PROFILS: readonly NomProfil[] = ["passif", "actif", "acheteur", "meteo"];
export const LIBELLES: Record<NomProfil, string> = {
  passif: "Gratuit passif",
  actif: "Gratuit actif",
  acheteur: "Acheteur de pignons",
  meteo: "Joueur météo",
};

export interface LigneJour {
  jour: number;
  km: number;
  dplus: number;
  gagnes: number;
  depenses: number;
  achetes: number;
  solde: number;
  niveau: number;
  heuresRoulees: number;
  heuresFringale: number;
  ravito: number;
  equipement: string;
}

export interface ResultatProfil {
  profil: NomProfil;
  jours: LigneJour[];
  evenements: Evenement[];
  transactions: Transaction[];
  etat: EtatCoureur;
  premierEquipementJour: number | null;
  plafondJour: number | null;
}

/** Ce que le rapport utilise d'une simulation (sans le journal complet). */
export type ResumeProfil = Pick<ResultatProfil, "profil" | "jours" | "premierEquipementJour" | "plafondJour">;

export interface OptionsSimulation {
  graine: number;
  jours: number;
  /** Continuer après `jours` jusqu'au plafond d'équipement (au plus ce nombre de jours). */
  joursMaxPlafond?: number;
  /** Observateur de chaque minute (tests). */
  observateur?: (i: Instantane) => void;
}

interface Joueur {
  profil: NomProfil;
  etat: EtatCoureur;
  evenements: Evenement[];
  transactions: Transaction[];
  ctx: Contexte;
  monde: Monde;
  rng: () => number;
  numEtape: number;
  /** Fin de la dernière étape planifiée, ou position actuelle si aucune. */
  derniere: Point;
}

function parseHeure(h: string): number {
  const [hh, mm] = h.split(":").map(Number);
  return hh * 60 + mm;
}

function enregistrer(j: Joueur, r: { etat: EtatCoureur; evenements: Evenement[]; transactions: Transaction[] }) {
  j.etat = r.etat;
  for (const e of r.evenements) j.evenements.push(e);
  for (const t of r.transactions) j.transactions.push(t);
}

/** Applique une action ; retourne false si elle est refusée. */
function agir(j: Joueur, action: Action): boolean {
  const r = appliquer(j.etat, action, j.ctx);
  if (r.refus) return false;
  enregistrer(j, r);
  return true;
}

function positionActuelle(j: Joueur): Point {
  const e = j.etat;
  if (!e.itineraire) return j.derniere;
  const s = e.itineraire.segments[Math.min(e.segIndex, e.itineraire.segments.length - 1)];
  return { x: s.x, y: s.y, cap: s.cap };
}

function nouvelleEtape(j: Joueur, depart: Point, cap: number, km: readonly number[]): Itineraire {
  j.numEtape++;
  const it = j.monde.etape(`${j.profil}-${j.numEtape}`, depart, cap, Math.round(entre(j.rng(), km)));
  j.derniere = fin(it);
  return it;
}

/** Cap suivant d'un joueur qui explore : il garde à peu près sa direction. */
function capExplorateur(j: Joueur): number {
  return (j.derniere.cap + (j.rng() * 2 - 1) * 60 + 360) % 360;
}

/** Remplit l'étape en cours et la file. */
function completerFile(j: Joueur, km: readonly number[], cap: () => number) {
  if (!j.etat.itineraire) {
    j.derniere = positionActuelle(j);
    agir(j, { type: "choisirEtape", itineraire: nouvelleEtape(j, j.derniere, cap(), km) });
  }
  while (j.etat.file.length < fileMax(j.etat.villesVisitees.length, j.ctx.p)) {
    if (!agir(j, { type: "mettreEnFile", itineraire: nouvelleEtape(j, j.derniere, cap(), km) })) break;
  }
}

function energieAVenir(e: EtatCoureur): number {
  return e.energie + e.barres.reduce((a, b) => a + b.restant, 0);
}

/** Donne un aliment, en l'achetant d'abord si la musette est vide. */
function donner(j: Joueur, aliment: Aliment): boolean {
  if (j.etat.musette[aliment] <= 0 && !agir(j, { type: "acheterRavito", aliment, quantite: 1 })) return false;
  return agir(j, { type: "manger", aliment });
}

/** Minutes avant le prochain coucher (la nuit remet l'énergie à 100 % : manger juste avant est perdu). */
function minutesAvantNuit(e: EtatCoureur, p: Parametres): number {
  const local = minuteLocale(e.t, e.decalageHoraireMin);
  return (e.coucherMin - local + 1440) % 1440;
}

/** Consommation estimée par heure de route, en %. */
function consoHoraire(e: EtatCoureur, p: Parametres): number {
  const v = vitessePlat(e.niveau, p) * 0.92;
  const parKm = consoParMetre(0, p) * 1000 + (8 / 100) * p.energie.consoPar100mDplus;
  return v * parKm * multiplicateurConso(e.niveau, e.equipement, e.distanceM / 1000, p);
}

/** Ravito d'un joueur actif : relance la fringale au gel, puis remplit l'estomac sans gaspiller. */
function ravitoManuel(j: Joueur) {
  const p = j.ctx.p;
  const place = () => p.estomac.capacite - j.etat.estomac;
  // Énergie utile : ce que le coureur peut brûler avant la nuit, au plus 100 %.
  const utile = () => Math.min(100, (minutesAvantNuit(j.etat, p) / 60) * consoHoraire(j.etat, p) + 10);
  const sert = (aliment: Aliment) => energieAVenir(j.etat) + p.ravito[aliment].energie <= utile();
  if (j.etat.fringale && place() >= p.ravito.gel.estomac && sert("gel")) donner(j, "gel");
  for (let essais = 0; essais < 10; essais++) {
    const e = j.etat;
    if (place() >= p.ravito.gel.estomac && sert("gel") && e.energie < 50) {
      if (!donner(j, "gel")) break;
    } else if (place() >= p.ravito.barre.estomac && sert("barre")) {
      if (!donner(j, "barre")) break;
    } else break;
  }
}

/** Améliorations d'équipement possibles maintenant, la moins chère d'abord. */
function ameliorations(e: EtatCoureur, p: Parametres, vises: readonly Emplacement[]) {
  return vises
    .map((emp) => {
      const def = p.equipement.emplacements[emp];
      const n = e.equipement[emp];
      return { emp, prix: n < def.prix.length && e.niveau >= def.niveauRequis ? def.prix[n] : Infinity };
    })
    .filter((a) => a.prix < Infinity)
    .sort((a, b) => a.prix - b.prix);
}

function acheterEquipementGratuit(j: Joueur, reserve: number, vises: readonly Emplacement[]) {
  for (;;) {
    const a = ameliorations(j.etat, j.ctx.p, vises)[0];
    if (!a || j.etat.pignons - a.prix < reserve) return;
    if (!agir(j, { type: "acheterEquipement", emplacement: a.emp })) return;
  }
}

/** Achète un pack de pignons si le solde ne couvre pas `besoin`. */
function assurerPignons(j: Joueur, besoin: number) {
  const pack = j.ctx.p.profils.acheteur.pack;
  while (j.etat.pignons < besoin) agir(j, { type: "crediterPack", pack });
}

function sessionAcheteur(j: Joueur) {
  const p = j.ctx.p;
  const e = () => j.etat;
  if (e().ravitoAutoJusqua - e().t < 24 * 60) {
    assurerPignons(j, p.options.ravitoAuto30jPrix);
    agir(j, { type: "acheterRavitoAuto", duree: "30j" });
  }
  for (const aliment of ["gel", "barre"] as const) {
    const manque = p.profils.acheteur.stockMusette - e().musette[aliment];
    if (manque > 0) {
      assurerPignons(j, manque * p.ravito[aliment].prix);
      agir(j, { type: "acheterRavito", aliment, quantite: manque });
    }
  }
  for (const a of ameliorations(e(), p, EMPLACEMENTS)) {
    assurerPignons(j, a.prix);
    agir(j, { type: "acheterEquipement", emplacement: a.emp });
  }
  ravitoManuel(j);
}

/** Note moyenne du vent sur les prochaines heures dans une direction (prévision exacte à 6 h). */
function noteVent(meteo: SourceMeteo, p: Parametres, depart: Point, cap: number, t: Minute, vKmh: number): number {
  const pas = 30;
  let somme = 0;
  let n = 0;
  for (let dt = 0; dt < p.profils.meteo.horizonH * 60; dt += pas) {
    const d = (vKmh * dt) / 60;
    const x = depart.x + d * Math.sin((cap * Math.PI) / 180);
    const y = depart.y + d * Math.cos((cap * Math.PI) / 180);
    const m = meteo(x, y, t + dt);
    somme += facteurVent(m, cap, p) * (m.pluie ? p.meteo.pluieFacteur : 1);
    n++;
  }
  return somme / n;
}

/** Le joueur météo choisit la direction la plus favorable et change d'itinéraire si besoin. */
function sessionMeteo(j: Joueur, km: readonly number[]) {
  const p = j.ctx.p;
  const e = j.etat;
  const ici = positionActuelle(j);
  const v = vitessePlat(e.niveau, p) * 0.9;
  const n = p.profils.meteo.capsTestes;
  let meilleur = { cap: 0, note: -Infinity };
  for (let i = 0; i < n; i++) {
    const cap = (360 * i) / n;
    const note = noteVent(j.ctx.meteo, p, ici, cap, e.t, v);
    if (note > meilleur.note) meilleur = { cap, note };
  }
  if (e.itineraire) {
    const actuelle = noteVent(j.ctx.meteo, p, ici, ici.cap, e.t, v);
    if (meilleur.note - actuelle > p.profils.meteo.margeChangement) {
      const avant = j.derniere;
      const it = nouvelleEtape(j, ici, meilleur.cap, km);
      if (!agir(j, { type: "choisirEtape", itineraire: it, file: [] })) j.derniere = avant;
    }
  }
  completerFile(j, km, () => (meilleur.cap + (j.rng() * 2 - 1) * 20 + 360) % 360);
}

function session(j: Joueur) {
  const p = j.ctx.p;
  switch (j.profil) {
    case "passif":
      completerFile(j, p.profils.passif.etapeKm, () => capExplorateur(j));
      return;
    case "actif":
      completerFile(j, p.profils.actif.etapeKm, () => capExplorateur(j));
      ravitoManuel(j);
      acheterEquipementGratuit(j, p.profils.actif.reserveRavito, p.profils.actif.emplacementsVises as Emplacement[]);
      return;
    case "acheteur":
      completerFile(j, p.profils.actif.etapeKm, () => capExplorateur(j));
      sessionAcheteur(j);
      return;
    case "meteo":
      sessionMeteo(j, p.profils.actif.etapeKm);
      ravitoManuel(j);
      acheterEquipementGratuit(j, p.profils.actif.reserveRavito, p.profils.actif.emplacementsVises as Emplacement[]);
      return;
  }
}

export function sessionsDuProfil(profil: NomProfil, p: Parametres): number[] {
  const s = profil === "passif" ? p.profils.passif.sessions : p.profils.actif.sessions;
  return s.map(parseHeure).sort((a, b) => a - b);
}

export function auPlafond(e: EtatCoureur, p: Parametres): boolean {
  return (
    bonusVitesseEquipement(e.equipement, 0, p) * 100 >= p.equipement.plafondVitessePct - 1e-9 &&
    baisseConsoEquipement(e.equipement, p) * 100 >= p.equipement.plafondConsoPct - 1e-9
  );
}

export function debutSimulation(p: Parametres): Minute {
  // Minuit, heure locale du joueur, le jour de départ.
  return Math.floor(Date.parse(p.simulation.dateDepart) / 60_000) - p.simulation.decalageHoraireMin;
}

export function simulerProfil(profil: NomProfil, p: Parametres, o: OptionsSimulation): ResultatProfil {
  const t0 = debutSimulation(p);
  const minutesParStatut: Record<Statut, number> = { roule: 0, fringale: 0, pause: 0, repos: 0, nuit: 0, neige: 0, ferry: 0 };
  const ctx: Contexte = {
    p,
    meteo: creerMeteo(o.graine, p),
    observateur: (i) => {
      minutesParStatut[i.statut]++;
      o.observateur?.(i);
    },
  };
  const etat = nouveauCoureur(t0, p, p.simulation.decalageHoraireMin);
  const j: Joueur = {
    profil,
    etat,
    evenements: [],
    transactions: transactionsDeDepart(etat),
    ctx,
    monde: creerMonde(o.graine, p),
    rng: generateur(hacher(o.graine, "joueur", profil === "acheteur" ? "actif" : profil)),
    numEtape: 0,
    derniere: { x: 0, y: 0, cap: 90 },
  };
  const sessions = sessionsDuProfil(profil, p);
  const jours: LigneJour[] = [];
  let premierEquipementJour: number | null = null;
  let plafondJour: number | null = null;
  const joursMax = Math.max(o.jours, o.joursMaxPlafond ?? 0);
  let derniereSemaineReglee: number | null = null;

  for (let d = 0; d < joursMax; d++) {
    if (d >= o.jours && plafondJour !== null) break;
    const debutJour = t0 + d * 1440;
    const avant = { distanceM: j.etat.distanceM, dplusM: j.etat.dplusM, nbTx: j.transactions.length, nbEv: j.evenements.length };
    for (const k in minutesParStatut) minutesParStatut[k as Statut] = 0;
    for (const s of sessions) {
      enregistrer(j, avancer(j.etat, debutJour + s, ctx));
      session(j);
    }
    enregistrer(j, avancer(j.etat, debutJour + 1440, ctx));
    // Fin de semaine de ligue : récompense moyenne d'un groupe Bronze, si le coureur a roulé.
    const finie = j.etat.ligue?.historique[0];
    if (finie && finie[0] !== derniereSemaineReglee) {
      derniereSemaineReglee = finie[0];
      if (finie[1] > 0) enregistrer(j, { ...crediterLigue(j.etat, Math.round(recompenseMoyenne("bronze", p)), finie[0], "bronze"), evenements: [] });
    }

    const tx = j.transactions.slice(avant.nbTx);
    const somme = (f: (t: Transaction) => boolean) => tx.filter(f).reduce((a, t) => a + t.montant, 0);
    const ligne: LigneJour = {
      jour: d + 1,
      km: (j.etat.distanceM - avant.distanceM) / 1000,
      dplus: j.etat.dplusM - avant.dplusM,
      gagnes: somme((t) => t.montant > 0 && t.motif !== "achat-pack" && t.motif !== "depart"),
      depenses: -somme((t) => t.montant < 0),
      achetes: somme((t) => t.motif === "achat-pack"),
      solde: j.etat.pignons,
      niveau: j.etat.niveau,
      heuresRoulees: minutesParStatut.roule / 60,
      heuresFringale: minutesParStatut.fringale / 60,
      ravito: j.evenements
        .slice(avant.nbEv)
        .reduce((a, e) => a + (e.type === "manger" ? e.energie : 0), 0),
      equipement: EMPLACEMENTS.filter((e) => j.etat.equipement[e] > 0)
        .map((e) => `${e}${j.etat.equipement[e]}`)
        .join(" "),
    };
    if (premierEquipementJour === null && tx.some((t) => t.motif === "equipement")) premierEquipementJour = d + 1;
    if (plafondJour === null && auPlafond(j.etat, p)) plafondJour = d + 1;
    jours.push(ligne);
  }
  return {
    profil,
    jours,
    evenements: j.evenements,
    transactions: j.transactions,
    etat: j.etat,
    premierEquipementJour,
    plafondJour,
  };
}
