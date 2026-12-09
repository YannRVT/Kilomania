// Cœur du moteur : simulation paresseuse minute par minute.
// - avancer(état, t) rejoue chaque minute de état.t à t ; aucune boucle par joueur ailleurs.
// - Chaque minute est une fonction pure de l'état : avancer de t0 à t2 donne exactement
//   le même état qu'avancer de t0 à t1 puis de t1 à t2.
// - appliquer(état, action) vérifie et applique une intention du joueur à l'instant état.t.
import { avancerDefis, intituleDefi, tirerDefis } from "./defis.ts";
import { semaineDe } from "./semaine.ts";
import { evenementRare, type EvenementRare } from "./prevision.ts";
import { noterDenivele, noterHC, nouveauxBadges, palierFranchi } from "./badges.ts";
import { colFerme, facteurMeteo, type SourceMeteo } from "./meteo.ts";
import { EMPLACEMENTS, type Emplacement, type Parametres } from "./parametres.ts";
import {
  consoParMetre,
  fileMax,
  multiplicateurConso,
  niveauPourXp,
  palierGrimpeur,
  vitesse,
} from "./regles.ts";
import type {
  EtatCoureur,
  Evenement,
  Instantane,
  Itineraire,
  Minute,
  Motif,
  Resultat,
  Segment,
  Statut,
  Transaction,
} from "./types.ts";

export interface Contexte {
  p: Parametres;
  meteo: SourceMeteo;
  /** Appelé à la fin de chaque minute simulée (tests, invariants, chronologie). */
  observateur?: (i: Instantane) => void;
}

const MIN_PAR_JOUR = 1440;

export function creerCoureur(t: Minute, p: Parametres, decalageHoraireMin = 0): EtatCoureur {
  const equipement = Object.fromEntries(EMPLACEMENTS.map((e) => [e, 0])) as EtatCoureur["equipement"];
  return {
    t,
    statut: "repos",
    energie: 100,
    estomac: 0,
    barres: [],
    fringale: false,
    pause: false,
    itineraire: null,
    segIndex: 0,
    segOffsetM: 0,
    file: [],
    dernierChangementItineraire: null,
    monteeEnCours: null,
    colFerme: null,
    xp: 0,
    niveau: 1,
    distanceM: 0,
    dplusM: 0,
    pignons: p.pignons.depart,
    reliquats: { km: 0, dplus: 0 },
    villesVisitees: [],
    colsFranchis: {},
    monteesDuJour: { jour: jourLocal(t, decalageHoraireMin), parCol: {} },
    decalageHoraireMin,
    coucherMin: p.nuit.coucherDefautH * 60,
    coucherEnAttente: null,
    dernierReglageCoucher: null,
    dernierReglageFuseau: null,
    debutNuit: null,
    finNuitPrevue: null,
    dernierReveil: null,
    formeJusqua: t,
    musette: { gel: 0, barre: 0 },
    equipement,
    ravitoAutoJusqua: t,
    dernierRavitoAuto: null,
    packsAchetes: 0,
    debut: t,
    ligue: { ...semaineDe(t), score: 0, km: 0, dplus: 0, historique: [] },
    badges: {},
    categoriesCols: {},
    everest: {},
    hcRecents: {},
  };
}

/** Crée un coureur ; s'il est créé pendant la fenêtre de nuit, il dort déjà. */
export function nouveauCoureur(t: Minute, p: Parametres, decalageHoraireMin = 0): EtatCoureur {
  const e = creerCoureur(t, p, decalageHoraireMin);
  transitionsNuit(e, p, new Sortie());
  // Les défis du premier jour sont visibles dès l'inscription.
  e.defis = tirerDefis(e, jourLocal(t, decalageHoraireMin), p);
  return e;
}

/** Transactions de départ (pignons offerts à la création), pour que le journal égale le solde. */
export function transactionsDeDepart(etat: EtatCoureur): Transaction[] {
  return etat.pignons ? [{ t: etat.t, motif: "depart", montant: etat.pignons }] : [];
}

export function jourLocal(t: Minute, decalage: number): number {
  return Math.floor((t + decalage) / MIN_PAR_JOUR);
}

export function minuteLocale(t: Minute, decalage: number): number {
  return (((t + decalage) % MIN_PAR_JOUR) + MIN_PAR_JOUR) % MIN_PAR_JOUR;
}

/** Début de la fenêtre de nuit contenant t, ou null si t est hors de la nuit. */
export function fenetreNuit(e: EtatCoureur, t: Minute, p: Parametres): Minute | null {
  const ecart = (minuteLocale(t, e.decalageHoraireMin) - e.coucherMin + MIN_PAR_JOUR) % MIN_PAR_JOUR;
  return ecart < p.nuit.dureeH * 60 ? t - ecart : null;
}

// ---------------------------------------------------------------------------
// Journal d'une exécution

class Sortie {
  evenements: Evenement[] = [];
  transactions: Transaction[] = [];
  /** Un col, une ville ou du D+ de col depuis la dernière vérification des badges. */
  badgesAVerifier = false;
  credit(e: EtatCoureur, motif: Motif, montant: number, detail?: string) {
    if (montant === 0) return;
    e.pignons += montant;
    this.transactions.push(detail ? { t: e.t, motif, montant, detail } : { t: e.t, motif, montant });
  }
}

function deriverStatut(e: EtatCoureur): Statut {
  if (e.debutNuit !== null && e.finNuitPrevue !== null && e.statut === "nuit") return "nuit";
  if (e.fringale) return "fringale";
  if (e.pause) return "pause";
  if (e.colFerme) return "neige";
  return e.itineraire ? "roule" : "repos";
}

function majStatut(e: EtatCoureur, s: Sortie) {
  const nouveau = deriverStatut(e);
  if (nouveau !== e.statut) {
    s.evenements.push({ t: e.t, type: "statut", de: e.statut, vers: nouveau, energie: e.energie });
    e.statut = nouveau;
  }
}

function passerEnStatut(e: EtatCoureur, vers: Statut, s: Sortie) {
  if (vers !== e.statut) {
    s.evenements.push({ t: e.t, type: "statut", de: e.statut, vers, energie: e.energie });
    e.statut = vers;
  }
}

function borner(e: EtatCoureur, p: Parametres) {
  e.energie = Math.min(100, Math.max(0, e.energie));
  e.estomac = Math.min(p.estomac.capacite, Math.max(0, e.estomac));
}

function majNiveau(e: EtatCoureur, p: Parametres, s: Sortie) {
  const n = niveauPourXp(e.xp, p);
  if (n !== e.niveau) {
    e.niveau = n;
    s.evenements.push({ t: e.t, type: "niveau", niveau: n });
  }
}

function crediterReliquats(e: EtatCoureur, s: Sortie) {
  for (const motif of ["km", "dplus"] as const) {
    const n = Math.floor(e.reliquats[motif]);
    if (n > 0) {
      e.reliquats[motif] -= n;
      s.credit(e, motif, n);
    }
  }
}

// ---------------------------------------------------------------------------
// Nuit

function endormir(e: EtatCoureur, debutFenetre: Minute, p: Parametres, s: Sortie) {
  e.debutNuit = e.t;
  e.finNuitPrevue = debutFenetre + p.nuit.dureeH * 60;
  passerEnStatut(e, "nuit", s);
}

function reveiller(e: EtatCoureur, p: Parametres, s: Sortie) {
  const duree = e.t - (e.debutNuit ?? e.t);
  if (duree >= p.nuit.formeMinH * 60) {
    e.formeJusqua = e.t + p.nuit.formeDureeH * 60;
    s.evenements.push({ t: e.t, type: "forme", jusqua: e.formeJusqua });
  }
  e.dernierReveil = e.t;
  e.finNuitPrevue = null;
  if (e.coucherEnAttente !== null) {
    e.coucherMin = e.coucherEnAttente;
    e.coucherEnAttente = null;
  }
  e.statut = "repos"; // provisoire, recalculé juste après
  s.evenements.push({ t: e.t, type: "statut", de: "nuit", vers: deriverStatut(e), energie: e.energie });
  e.statut = deriverStatut(e);
}

/** Nuit calquée : s'endormir au début de la fenêtre, se réveiller 8 h après. Idempotent. */
function transitionsNuit(e: EtatCoureur, p: Parametres, s: Sortie) {
  if (e.statut === "nuit") {
    if (e.finNuitPrevue !== null && e.t >= e.finNuitPrevue) reveiller(e, p, s);
  } else {
    const debut = fenetreNuit(e, e.t, p);
    if (debut !== null && (e.dernierReveil === null || debut >= e.dernierReveil)) endormir(e, debut, p, s);
  }
}

// ---------------------------------------------------------------------------
// Itinéraire

/** À appeler à chaque entrée dans un segment (début d'itinéraire ou segment suivant). */
function entrerSegment(e: EtatCoureur, p: Parametres) {
  const it = e.itineraire;
  if (!it) return;
  const seg = it.segments[e.segIndex];
  const prec = e.segIndex > 0 ? it.segments[e.segIndex - 1] : undefined;
  if (seg?.col && prec?.col?.id !== seg.col.id) {
    const id = seg.col.id;
    const n = (e.monteesDuJour.parCol[id] ?? 0) + 1;
    e.monteesDuJour.parCol[id] = n;
    e.monteeEnCours = { colId: id, payante: n <= p.pignons.monteesRentablesParJour };
  }
}

function demarrerItineraire(e: EtatCoureur, it: Itineraire | null, p: Parametres) {
  e.itineraire = it;
  e.segIndex = 0;
  e.segOffsetM = 0;
  e.monteeEnCours = null;
  e.colFerme = null;
  entrerSegment(e, p);
}

/**
 * Col fermé par la neige juste devant le coureur : il est au pied (début du premier segment
 * de la montée) et le sommet est enneigé à cette minute. Renvoie l'identifiant du col.
 */
function colFermeDevant(e: EtatCoureur, ctx: Contexte): string | null {
  const it = e.itineraire;
  if (!it || e.segOffsetM !== 0) return null;
  const seg = it.segments[e.segIndex];
  const id = seg?.col?.id;
  if (!id || it.segments[e.segIndex - 1]?.col?.id === id) return null;
  const sommet = it.segments.slice(e.segIndex).find((s) => s.sommet && s.col?.id === id);
  if (!sommet) return null;
  const altitude = sommet.altitude + (sommet.longueurM * sommet.pente) / 100;
  return colFerme(ctx.meteo, sommet.x, sommet.y, altitude, e.t, ctx.p) ? id : null;
}

function finirSegment(e: EtatCoureur, p: Parametres, s: Sortie) {
  const it = e.itineraire!;
  const seg = it.segments[e.segIndex];
  if (seg.region && !(e.regionsTraversees ??= []).includes(seg.region)) {
    e.regionsTraversees.push(seg.region);
    s.badgesAVerifier = true;
  }
  if (seg.col && seg.sommet) {
    const id = seg.col.id;
    const premier = !(id in e.colsFranchis);
    e.colsFranchis[id] = (e.colsFranchis[id] ?? 0) + 1;
    const base = p.pignons.cols[seg.col.categorie];
    s.credit(e, "col", premier ? base : Math.round(base * p.pignons.colRepassage), id);
    s.evenements.push({ t: e.t, type: "col", id, categorie: seg.col.categorie, premier });
    e.monteeEnCours = null;
    (e.categoriesCols ??= {})[id] = seg.col.categorie;
    if (e.defis) e.defis.cols++;
    if (seg.col.categorie === "HC") noterHC(e, id);
    s.badgesAVerifier = true;
  }
  if (seg.ville) {
    const nouvelle = !e.villesVisitees.includes(seg.ville);
    if (nouvelle) {
      e.villesVisitees.push(seg.ville);
      s.credit(e, "ville", p.pignons.nouvelleVille, seg.ville);
    }
    s.evenements.push({ t: e.t, type: "ville", id: seg.ville, nouvelle });
    s.badgesAVerifier = true;
  }
  e.segIndex++;
  e.segOffsetM = 0;
  if (e.segIndex >= it.segments.length) {
    s.evenements.push({ t: e.t, type: "arrivee", itineraire: it.id, distanceM: e.distanceM });
    demarrerItineraire(e, e.file.shift() ?? null, p);
  } else {
    entrerSegment(e, p);
  }
}

function enObscurite(e: EtatCoureur, p: Parametres): boolean {
  const h = minuteLocale(e.t, e.decalageHoraireMin) / 60;
  return h < p.vitesse.jourDebutH || h >= p.vitesse.jourFinH;
}

/** Fait rouler le coureur pendant `secondes`. Retourne la vitesse maximale atteinte et sa pente. */
function rouler(e: EtatCoureur, secondes: number, ctx: Contexte, s: Sortie): { v: number; pente: number } {
  const { p } = ctx;
  let reste = secondes;
  let vMax = 0;
  let penteMax = 0;
  const obscurite = enObscurite(e, p);
  const enForme = e.t < e.formeJusqua;
  const grimpeur = palierGrimpeur(Object.keys(e.colsFranchis).length, p);
  while (reste > 1e-9 && e.itineraire && !e.fringale) {
    const seg = e.itineraire.segments[e.segIndex];
    if (e.segOffsetM >= seg.longueurM - 1e-9) {
      finirSegment(e, p, s);
      continue;
    }
    const ferme = colFermeDevant(e, ctx);
    if (ferme) {
      e.colFerme = ferme;
      s.evenements.push({ t: e.t, type: "colFerme", id: ferme, itineraire: e.itineraire.id });
      break;
    }
    const meteo = ctx.meteo(seg.x, seg.y, e.t);
    const fMeteo = facteurMeteo(meteo, seg.cap, p);
    const v = vitesse(
      {
        niveau: e.niveau,
        equipement: e.equipement,
        enForme,
        energie: e.energie,
        pente: seg.pente,
        facteurMeteo: fMeteo,
        obscurite,
        palierGrimpeur: grimpeur,
      },
      p,
    );
    if (v > vMax) {
      vMax = v;
      penteMax = seg.pente;
    }
    const chaleur = meteo.temperatureC > p.energie.chaleurSeuilC ? p.energie.chaleurFacteur : 1;
    const effort = Math.pow(1 / fMeteo, p.energie.ventSurConsommation);
    const c =
      consoParMetre(seg.pente, p) *
      multiplicateurConso(e.niveau, e.equipement, e.distanceM / 1000, p) *
      chaleur *
      effort;
    const vms = v / 3.6;
    const d = Math.min(seg.longueurM - e.segOffsetM, vms * reste, e.energie / c);
    e.segOffsetM += d;
    reste -= d / vms;
    e.energie -= c * d;
    e.distanceM += d;
    const dplus = seg.pente > 0 ? (d * seg.pente) / 100 : 0;
    e.dplusM += dplus;
    if (seg.col && dplus > 0) {
      noterDenivele(e, seg.col.id, dplus, p);
      s.badgesAVerifier = true;
    }
    e.xp += (d / 1000) * p.xp.parKm + dplus / p.xp.metresDplusParXp;
    if (e.ligue) {
      e.ligue.score += d / 1000 + dplus / p.ligues.metresDplusParPoint;
      if (e.ligue.km !== undefined) e.ligue.km += d / 1000;
      if (e.ligue.dplus !== undefined) e.ligue.dplus += dplus;
    }
    e.reliquats.km += (d / 1000) * p.pignons.parKm;
    const dplusPayant = !(seg.col && e.monteeEnCours?.colId === seg.col.id && !e.monteeEnCours.payante);
    if (dplusPayant) e.reliquats.dplus += (dplus / 100) * p.pignons.par100mDplus;
    if (e.energie <= 1e-9) {
      e.energie = 0;
      e.fringale = true;
      if (e.t < e.ravitoAutoJusqua && e.musette.gel === 0 && e.musette.barre === 0) s.evenements.push({ t: e.t, type: "stockVide" });
    }
  }
  return { v: vMax, pente: penteMax };
}

// ---------------------------------------------------------------------------
// Ravito

export type Aliment = "gel" | "barre";

export interface Refus {
  code: string;
  message: string;
  /** Minutes à attendre avant de pouvoir réessayer. */
  attenteMin?: number;
  /** Pignons manquants. */
  manque?: number;
}

function refusManger(e: EtatCoureur, aliment: Aliment, p: Parametres): Refus | null {
  if (e.statut === "nuit") return { code: "nuit", message: "Le coureur dort : impossible de manger pendant la nuit." };
  if (e.musette[aliment] <= 0) return { code: "stock", message: `Plus de ${aliment} dans la musette.` };
  const place = p.estomac.capacite - e.estomac;
  const besoin = p.ravito[aliment].estomac;
  if (besoin > place + 1e-9) {
    const attenteMin = Math.ceil(((besoin - place) / p.estomac.digestionParH) * 60);
    return { code: "estomac", message: `Estomac trop plein : encore ${attenteMin} min de digestion.`, attenteMin };
  }
  return null;
}

function manger(e: EtatCoureur, aliment: Aliment, auto: boolean, p: Parametres, s: Sortie) {
  const r = p.ravito[aliment];
  e.musette[aliment]--;
  e.estomac += r.estomac;
  if (aliment === "gel") {
    e.energie = Math.min(100, e.energie + r.energie);
    if (e.fringale && e.energie > 0) e.fringale = false; // le gel relance tout de suite
  } else {
    e.barres.push({ restant: r.energie });
  }
  s.evenements.push({ t: e.t, type: "manger", aliment, energie: r.energie, auto });
}

function energieAVenir(e: EtatCoureur): number {
  return e.energie + e.barres.reduce((a, b) => a + b.restant, 0);
}

/**
 * Ravito automatique : fait ce qu'un joueur actif fait à la main. Il relance une fringale
 * au gel tout de suite, et sinon passe toutes les `intervalleMin` minutes manger ce qui est
 * utile, dans la limite de l'estomac et de la musette.
 */
function ravitoAuto(e: EtatCoureur, p: Parametres, s: Sortie) {
  if (e.t >= e.ravitoAutoJusqua || e.statut === "nuit") return;
  if (e.fringale && !refusManger(e, "gel", p)) manger(e, "gel", true, p, s);
  // Le gel agit tout de suite : surveillé à chaque minute, pour ne pas laisser venir la fringale entre deux passages.
  if (e.energie < 20 && !refusManger(e, "gel", p) && energieAVenir(e) + p.ravito.gel.energie <= 100) manger(e, "gel", true, p, s);
  if (e.dernierRavitoAuto !== null && e.t - e.dernierRavitoAuto < p.options.ravitoAutoIntervalleMin) return;
  e.dernierRavitoAuto = e.t;
  while (!refusManger(e, "barre", p) && energieAVenir(e) + p.ravito.barre.energie <= 100) manger(e, "barre", true, p, s);
}

// ---------------------------------------------------------------------------
// Une minute

function minute(e: EtatCoureur, ctx: Contexte, s: Sortie) {
  const { p } = ctx;
  const jour = jourLocal(e.t, e.decalageHoraireMin);
  if (e.monteesDuJour.jour !== jour) e.monteesDuJour = { jour, parCol: {} };
  if (e.defis?.jour !== jour) e.defis = tirerDefis(e, jour, p);
  if (!e.ligue || e.t >= e.ligue.fin) changerSemaine(e, p);

  transitionsNuit(e, p, s);

  // Digestion et barres en diffusion (aussi pendant la nuit : c'est de la digestion).
  e.estomac = Math.max(0, e.estomac - p.estomac.digestionParH / 60);
  const diffusion = p.ravito.barre.energie / p.ravito.barre.dureeH / 60;
  for (const b of e.barres) {
    const g = Math.min(b.restant, diffusion);
    b.restant -= g;
    e.energie = Math.min(100, e.energie + g);
  }
  e.barres = e.barres.filter((b) => b.restant > 1e-9);

  ravitoAuto(e, p, s);
  // Au pied d'un col fermé, le coureur repart dès que le col rouvre.
  if (e.colFerme && colFermeDevant(e, ctx) !== e.colFerme) e.colFerme = null;
  majStatut(e, s);

  let vitesseKmh = 0;
  let pente = 0;
  switch (e.statut) {
    case "nuit":
      e.energie += p.energie.recupNuitParH / 60;
      e.xp += p.nuit.xpParH / 60;
      break;
    case "fringale":
    case "pause":
    case "repos":
    case "neige":
      e.energie += p.energie.recupJourParH / 60;
      break;
    case "roule": {
      const avant = [e.distanceM, e.dplusM];
      const r = rouler(e, 60, ctx, s);
      vitesseKmh = r.v;
      pente = r.pente;
      if (palierFranchi(avant[0], e.distanceM, avant[1], e.dplusM, p)) s.badgesAVerifier = true;
      break;
    }
    case "ferry":
      break;
  }
  if (e.fringale && e.energie >= p.energie.repriseFringale - 1e-9) e.fringale = false;
  borner(e, p);
  crediterReliquats(e, s);
  if (s.badgesAVerifier) debloquerBadges(e, p, s);
  for (const d of avancerDefis(e, e.t)) {
    s.credit(e, "defi", d.pignons, intituleDefi(d.type, d.cible));
    s.evenements.push({ t: e.t, type: "defi", defi: d.type, pignons: d.pignons });
  }
  majNiveau(e, p, s);
  majStatut(e, s);
  ctx.observateur?.({
    t: e.t,
    statut: e.statut,
    energie: e.energie,
    estomac: e.estomac,
    vitesseKmh,
    pente,
    distanceM: e.distanceM,
    lieu:
      e.statut === "roule" && e.itineraire
        ? { ...lieuSegment(e.itineraire.segments[Math.min(e.segIndex, e.itineraire.segments.length - 1)]), itineraire: e.itineraire.id }
        : undefined,
  });
  e.t++;
  // L'état est daté de e.t : son statut doit déjà refléter la nuit à cette minute.
  transitionsNuit(e, p, s);
}

/** Avance l'état minute par minute jusqu'à tFin (exclu : l'état final est daté de tFin). */
const lieuSegment = (s: Segment) => ({ x: s.x, y: s.y });

/** Tempête ou canicule rencontrée sur un itinéraire : première minute, distance totale du coureur à ce moment. */
export interface AlerteMeteo {
  type: EvenementRare;
  t: Minute;
  itineraire: string;
  distanceM: number;
}

/**
 * Événements rares (tempête, canicule) que le coureur traversera en roulant dans les `dureeMin`
 * prochaines minutes si le joueur ne fait rien : la première minute de chacun. Annoncés sur la carte,
 * avant la validation d'une étape et par une notification « il faut agir ».
 */
export function alertesMeteo(etat: EtatCoureur, dureeMin: number, ctx: Contexte): AlerteMeteo[] {
  const alertes: AlerteMeteo[] = [];
  avancer(etat, etat.t + dureeMin, {
    ...ctx,
    observateur: (i) => {
      ctx.observateur?.(i);
      const lieu = i.lieu;
      if (!lieu) return;
      const type = evenementRare(ctx.meteo(lieu.x, lieu.y, i.t), ctx.p);
      if (type && !alertes.some((a) => a.type === type && a.itineraire === lieu.itineraire))
        alertes.push({ type, t: i.t, itineraire: lieu.itineraire, distanceM: i.distanceM });
    },
  });
  return alertes;
}

/** Nouvelle semaine de ligue : le score de la semaine finie passe dans l'historique (les plus récentes). */
function changerSemaine(e: EtatCoureur, p: Parametres) {
  const finie: EtatCoureur["ligue"] = e.ligue;
  const historique: NonNullable<EtatCoureur["ligue"]>["historique"] = finie
    ? [[finie.debut, finie.score, finie.km, finie.dplus], ...finie.historique]
    : [];
  e.ligue = {
    ...semaineDe(e.t),
    score: 0,
    km: 0,
    dplus: 0,
    historique: historique.slice(0, p.ligues.historiqueSemaines),
    versees: (e.ligue?.versees ?? []).slice(0, p.ligues.historiqueSemaines),
  };
}

/** Score de ligue d'une semaine (par son début) ; null si l'état ne la connaît pas (ou plus). */
export function scoreDeSemaine(e: EtatCoureur, debut: Minute): number | null {
  if (!e.ligue) return null;
  if (e.ligue.debut === debut) return e.ligue.score;
  return e.ligue.historique.find(([d]) => d === debut)?.[1] ?? null;
}

/** Km et D+ d'une semaine (par son début) ; null si l'état ne les connaît pas. */
export function totauxDeSemaine(e: EtatCoureur, debut: Minute): { km: number; dplus: number } | null {
  if (!e.ligue) return null;
  const [km, dplus] = e.ligue.debut === debut ? [e.ligue.km, e.ligue.dplus] : (e.ligue.historique.find(([d]) => d === debut)?.slice(2) ?? []);
  return km === undefined || dplus === undefined ? null : { km, dplus };
}

/** Badge accordé par le serveur (classement de fin de semaine), sans pignons : une seule fois. */
export function accorderBadge(etat: EtatCoureur, id: string): EtatCoureur {
  if (etat.badges?.[id] !== undefined) return etat;
  const e = structuredClone(etat);
  e.badges = { ...e.badges, [id]: e.t };
  return e;
}

/**
 * Récompense de ligue d'une semaine finie, versée par le serveur (jamais une intention du joueur).
 * Une seule fois par semaine : l'état garde les semaines versées.
 */
export function crediterLigue(etat: EtatCoureur, montant: number, semaine: Minute, detail: string): { etat: EtatCoureur; transactions: Transaction[] } {
  if (etat.ligue?.versees?.includes(semaine)) return { etat, transactions: [] };
  const e = structuredClone(etat);
  e.pignons += montant;
  if (e.ligue) e.ligue.versees = [semaine, ...(e.ligue.versees ?? [])];
  return { etat: e, transactions: [{ t: e.t, motif: "ligue", montant, detail }] };
}

/** Débloque les badges mérités : une seule fois chacun, avec leurs pignons. */
function debloquerBadges(e: EtatCoureur, p: Parametres, s: Sortie) {
  s.badgesAVerifier = false;
  const badges = (e.badges ??= {});
  for (const b of nouveauxBadges(e, p)) {
    badges[b.id] = e.t;
    if (b.pignons > 0) s.credit(e, "badge", b.pignons, b.id);
    s.evenements.push({ t: e.t, type: "badge", id: b.id, pignons: b.pignons });
  }
}

export function avancer(etat: EtatCoureur, tFin: Minute, ctx: Contexte): Resultat {
  const e = structuredClone(etat);
  const s = new Sortie();
  // Badges mérités hors du roulage (état d'avant la phase 11, région de départ ajoutée par le serveur) :
  // vérifiés à chaque avancement, une seule fois chacun.
  if (e.t < tFin) debloquerBadges(e, ctx.p, s);
  while (e.t < tFin) minute(e, ctx, s);
  return { etat: e, evenements: s.evenements, transactions: s.transactions };
}

// ---------------------------------------------------------------------------
// Actions du joueur (intentions vérifiées par le serveur)

export type Action =
  /** Remplace l'étape en cours ; `file`, si fourni, remplace aussi la file dans le même changement. */
  | { type: "choisirEtape"; itineraire: Itineraire; file?: Itineraire[] }
  | { type: "mettreEnFile"; itineraire: Itineraire }
  | { type: "remplacerFile"; file: Itineraire[] }
  | { type: "acheterRavito"; aliment: Aliment; quantite: number }
  | { type: "acheterEquipement"; emplacement: Emplacement }
  | { type: "acheterCosmetique"; id: string }
  | { type: "acheterStats" }
  | { type: "acheterRavitoAuto"; duree: "24h" | "30j" }
  | { type: "crediterPack"; pack: string }
  | { type: "manger"; aliment: Aliment }
  | { type: "pause" }
  | { type: "reprendre" }
  | { type: "reglerCoucher"; minutes: number }
  /** Le téléphone a changé de fuseau : le coucher suit l'heure locale. */
  | { type: "reglerFuseau"; decalageMin: number }
  | { type: "reveiller" };

export interface ResultatAction extends Resultat {
  refus?: Refus;
}

function refusChangement(e: EtatCoureur, p: Parametres): Refus | null {
  const d = e.dernierChangementItineraire;
  const delai = p.itineraire.delaiChangementMin;
  if (d !== null && e.t - d < delai) {
    const attenteMin = delai - (e.t - d);
    return { code: "changement", message: `Prochain changement d'itinéraire dans ${attenteMin} min.`, attenteMin };
  }
  return null;
}

/** Refus si un réglage a déjà été fait aujourd'hui (jour local), avec l'attente jusqu'à minuit. */
function refusUnParJour(e: EtatCoureur, dernier: Minute | null | undefined, code: string, quoi: string): Refus | null {
  if (dernier === null || dernier === undefined) return null;
  if (jourLocal(dernier, e.decalageHoraireMin) !== jourLocal(e.t, e.decalageHoraireMin)) return null;
  const attenteMin = MIN_PAR_JOUR - minuteLocale(e.t, e.decalageHoraireMin);
  const h = Math.floor(attenteMin / 60);
  const m = attenteMin % 60;
  return {
    code,
    message: `Tu as déjà changé ${quoi} aujourd'hui. Tu pourras le refaire dans ${h} h ${String(m).padStart(2, "0")}, à minuit.`,
    attenteMin,
  };
}

function payer(e: EtatCoureur, prix: number, motif: Motif, s: Sortie, detail?: string): Refus | null {
  if (e.pignons < prix) {
    const manque = prix - e.pignons;
    return { code: "pignons", message: `Il manque ${manque} pignons.`, manque };
  }
  s.credit(e, motif, -prix, detail);
  return null;
}

/** Applique une action à l'instant etat.t (avancer d'abord jusqu'à « maintenant »). */
export function appliquer(etat: EtatCoureur, action: Action, ctx: Contexte): ResultatAction {
  const { p } = ctx;
  const e = structuredClone(etat);
  const s = new Sortie();
  const refus = executer(e, action, p, s);
  borner(e, p);
  majStatut(e, s);
  return { etat: refus ? etat : e, evenements: refus ? [] : s.evenements, transactions: refus ? [] : s.transactions, refus: refus ?? undefined };
}

function executer(e: EtatCoureur, a: Action, p: Parametres, s: Sortie): Refus | null {
  switch (a.type) {
    case "choisirEtape": {
      if (a.file && a.file.length > fileMax(e.villesVisitees.length, p))
        return { code: "file", message: `File pleine (${fileMax(e.villesVisitees.length, p)} étapes au maximum).` };
      if (e.itineraire) {
        const r = refusChangement(e, p);
        if (r) return r;
        e.dernierChangementItineraire = e.t;
      }
      demarrerItineraire(e, a.itineraire, p);
      if (a.file) e.file = [...a.file];
      return null;
    }
    case "mettreEnFile": {
      if (!e.itineraire) {
        demarrerItineraire(e, a.itineraire, p);
        return null;
      }
      const max = fileMax(e.villesVisitees.length, p);
      if (e.file.length >= max) return { code: "file", message: `File pleine (${max} étapes au maximum).` };
      e.file.push(a.itineraire);
      return null;
    }
    case "remplacerFile": {
      const max = fileMax(e.villesVisitees.length, p);
      if (a.file.length > max) return { code: "file", message: `File pleine (${max} étapes au maximum).` };
      if (e.file.length > 0) {
        const r = refusChangement(e, p);
        if (r) return r;
        e.dernierChangementItineraire = e.t;
      }
      e.file = [...a.file];
      return null;
    }
    case "acheterRavito": {
      const prix = p.ravito[a.aliment].prix * a.quantite;
      const r = payer(e, prix, a.aliment, s, `${a.quantite}`);
      if (r) return r;
      e.musette[a.aliment] += a.quantite;
      return null;
    }
    case "acheterEquipement": {
      const def = p.equipement.emplacements[a.emplacement];
      const niveauActuel = e.equipement[a.emplacement];
      if (e.niveau < def.niveauRequis)
        return { code: "verrou", message: `Emplacement débloqué au niveau ${def.niveauRequis}.` };
      if (niveauActuel >= def.prix.length) return { code: "max", message: "Équipement déjà au niveau maximum." };
      const r = payer(e, def.prix[niveauActuel], "equipement", s, `${a.emplacement}:${niveauActuel + 1}`);
      if (r) return r;
      e.equipement[a.emplacement] = niveauActuel + 1;
      return null;
    }
    case "acheterStats": {
      if (e.statsAvancees) return { code: "possede", message: "Tu as déjà les stats avancées." };
      const r = payer(e, p.options.statsAvanceesPrix, "stats", s);
      if (r) return r;
      e.statsAvancees = true;
      return null;
    }
    case "acheterCosmetique": {
      const def = p.cosmetiques.find((x) => x.id === a.id);
      if (!def) return { code: "inconnu", message: "Ce cosmétique n'existe pas." };
      if (e.cosmetiques?.includes(a.id)) return { code: "possede", message: "Tu as déjà ce cosmétique." };
      const r = payer(e, def.prix, "cosmetique", s, a.id);
      if (r) return r;
      (e.cosmetiques ??= []).push(a.id);
      return null;
    }
    case "acheterRavitoAuto": {
      const prix = a.duree === "24h" ? p.options.ravitoAuto24hPrix : p.options.ravitoAuto30jPrix;
      const r = payer(e, prix, "ravito-auto", s, a.duree);
      if (r) return r;
      const duree = a.duree === "24h" ? MIN_PAR_JOUR : 30 * MIN_PAR_JOUR;
      e.ravitoAutoJusqua = Math.max(e.ravitoAutoJusqua, e.t) + duree;
      return null;
    }
    case "crediterPack": {
      const pack = p.packs.find((x) => x.nom === a.pack);
      if (!pack) return { code: "pack", message: `Pack inconnu : ${a.pack}.` };
      const montant = e.packsAchetes === 0 ? pack.pignons * 2 : pack.pignons;
      e.packsAchetes++;
      s.credit(e, "achat-pack", montant, pack.nom);
      return null;
    }
    case "manger": {
      const r = refusManger(e, a.aliment, p);
      if (r) return r;
      manger(e, a.aliment, false, p, s);
      return null;
    }
    case "pause":
      e.pause = true;
      return null;
    case "reprendre":
      e.pause = false;
      return null;
    case "reglerCoucher": {
      const h = a.minutes / 60;
      if (!Number.isInteger(a.minutes) || !(h >= 20 || h <= 2) || a.minutes < 0 || a.minutes >= MIN_PAR_JOUR)
        return { code: "coucher", message: "Le coucher doit être entre 20 h et 2 h." };
      const r = refusUnParJour(e, e.dernierReglageCoucher, "coucher_du_jour", "l'heure de coucher");
      if (r) return r;
      e.coucherEnAttente = a.minutes;
      e.dernierReglageCoucher = e.t;
      return null;
    }
    case "reglerFuseau": {
      if (!Number.isInteger(a.decalageMin) || a.decalageMin < -12 * 60 || a.decalageMin > 14 * 60)
        return { code: "fuseau", message: "Fuseau horaire invalide." };
      if (a.decalageMin === e.decalageHoraireMin) return null;
      // Un changement par jour : on ne peut pas faire glisser sa nuit sans fin en changeant de fuseau.
      const r = refusUnParJour(e, e.dernierReglageFuseau, "fuseau_du_jour", "le fuseau horaire");
      if (r) return r;
      // La nuit en cours garde sa fin prévue (jamais plus de 8 h) ; les suivantes suivent l'heure locale.
      e.decalageHoraireMin = a.decalageMin;
      e.dernierReglageFuseau = e.t;
      return null;
    }
    case "reveiller": {
      if (e.statut !== "nuit") return { code: "eveille", message: "Le coureur ne dort pas." };
      reveiller(e, p, s);
      return null;
    }
  }
}

/** Avance jusqu'à t puis applique l'action ; concatène les journaux. */
export function jouer(etat: EtatCoureur, t: Minute, action: Action, ctx: Contexte): ResultatAction {
  const a = avancer(etat, t, ctx);
  const b = appliquer(a.etat, action, ctx);
  return {
    etat: b.etat,
    evenements: [...a.evenements, ...b.evenements],
    transactions: [...a.transactions, ...b.transactions],
    refus: b.refus,
  };
}

export interface PointChronologie {
  t: Minute;
  distanceM: number;
  energie: number;
  estomac: number;
  vitesseKmh: number;
  statut: Statut;
}

/**
 * Chronologie d'environ `dureeMin` minutes que l'app anime sans formule de jeu.
 * Chaque point donne l'état daté de `t` (comme avancer(état, t)) : l'instantané de la minute t−1
 * porte la distance atteinte à la fin de cette minute, donc à l'instant t.
 */
export function chronologie(etat: EtatCoureur, dureeMin: number, ctx: Contexte, pasMin = 5): PointChronologie[] {
  const points: PointChronologie[] = [];
  avancer(etat, etat.t + dureeMin, {
    ...ctx,
    observateur: (i) => {
      const t = i.t + 1;
      if ((t - etat.t) % pasMin === 0)
        points.push({ t, distanceM: i.distanceM, energie: i.energie, estomac: i.estomac, vitesseKmh: i.vitesseKmh, statut: i.statut });
    },
  });
  return points;
}
