import type { DefisDuJour } from "./defis.ts";
import type { CategorieCol, Emplacement } from "./parametres.ts";

/** Temps en minutes entières depuis l'époque Unix (UTC). Le moteur avance par pas d'une minute. */
export type Minute = number;

/** « neige » : arrêté au pied d'un col fermé par la neige, jusqu'à sa réouverture. */
export type Statut = "roule" | "fringale" | "pause" | "repos" | "nuit" | "neige" | "ferry";

/** Segment d'environ 100 m. Coordonnées projetées en km (type Lambert-93 / 1000). */
export interface Segment {
  longueurM: number;
  /** Pente en %, positive en montée. */
  pente: number;
  /** Altitude au début du segment, en m. */
  altitude: number;
  x: number;
  y: number;
  /** Cap de la route, en degrés (0 = nord, 90 = est). */
  cap: number;
  /** Segment appartenant à la montée d'un col. */
  col?: { id: string; categorie: CategorieCol };
  /** Le sommet du col est à la fin de ce segment. */
  sommet?: boolean;
  /** Ville atteinte à la fin de ce segment. */
  ville?: string;
  /** Région (code INSEE) où commence le segment : sur le premier segment et à chaque changement de région. */
  region?: string;
  /** Traversée en ferry : segment de longueur nulle (aucun km), franchi aussitôt (phase 19). */
  ferry?: { depart: string; arrivee: string };
}

export interface Itineraire {
  id: string;
  segments: Segment[];
}

export interface BarreEnCours {
  /** Énergie qui reste à diffuser, en %. */
  restant: number;
}

export type NiveauxEquipement = Record<Emplacement, number>;

export interface EtatCoureur {
  t: Minute;
  statut: Statut;
  energie: number;
  estomac: number;
  barres: BarreEnCours[];
  fringale: boolean;
  pause: boolean;

  itineraire: Itineraire | null;
  segIndex: number;
  segOffsetM: number;
  file: Itineraire[];
  dernierChangementItineraire: Minute | null;
  /** Montée de col en cours : ses mètres de D+ rapportent-ils des pignons ? */
  monteeEnCours: { colId: string; payante: boolean } | null;
  /** Col fermé par la neige devant lequel le coureur attend. Absent des états d'avant la phase 7. */
  colFerme?: string | null;

  xp: number;
  niveau: number;
  distanceM: number;
  dplusM: number;

  pignons: number;
  /** Fractions de pignons pas encore créditées (km, D+). */
  reliquats: { km: number; dplus: number };
  villesVisitees: string[];
  /** Nombre de passages au sommet par col. */
  colsFranchis: Record<string, number>;
  /** Montées commencées aujourd'hui, par col (anti-farm). */
  monteesDuJour: { jour: number; parCol: Record<string, number> };

  /** Décalage de l'heure locale du téléphone par rapport à UTC, en minutes. */
  decalageHoraireMin: number;
  /** Heure de coucher locale, en minutes depuis minuit. */
  coucherMin: number;
  coucherEnAttente: number | null;
  /** Dernier réglage de l'heure de coucher (un par jour local). Absent des états d'avant la phase 4. */
  dernierReglageCoucher?: Minute | null;
  /** Dernier changement de fuseau horaire (un par jour local). Absent des états d'avant la phase 4. */
  dernierReglageFuseau?: Minute | null;
  /** Début réel de la nuit en cours (ou de la dernière nuit). */
  debutNuit: Minute | null;
  /** Fin prévue de la nuit en cours : début de la fenêtre de nuit + 8 h. */
  finNuitPrevue: Minute | null;
  /** Dernier réveil : une fenêtre de nuit commencée avant ne compte plus. */
  dernierReveil: Minute | null;
  formeJusqua: Minute;

  musette: { gel: number; barre: number };
  equipement: NiveauxEquipement;
  ravitoAutoJusqua: Minute;
  /** Dernier passage du ravito automatique. */
  dernierRavitoAuto: Minute | null;
  /** Nombre de packs de pignons achetés (le premier est doublé). */
  packsAchetes: number;

  /** Badges débloqués : identifiant → minute du déblocage. Absent des états d'avant la phase 11. */
  badges?: Record<string, Minute>;
  /** Score de ligue de la semaine de Paris en cours (km + D+/50 m) et des semaines précédentes. */
  ligue?: {
    debut: Minute;
    fin: Minute;
    score: number;
    /** Km et D+ (m) de la semaine, pour les classements (absents des semaines commencées avant la phase 15). */
    km?: number;
    dplus?: number;
    /** Semaines finies, les plus récentes d'abord : [début, score, km, D+]. */
    historique: [Minute, number, number?, number?][];
    /** Semaines (par leur début) dont la récompense est versée : jamais deux fois. */
    versees?: Minute[];
  };
  /** Création du coureur (première semaine des défis). Absent des états d'avant la phase 12. */
  debut?: Minute;
  /** Défis du jour local. Absent jusqu'à la première minute simulée après la phase 12. */
  defis?: DefisDuJour;
  /** Régions traversées (code INSEE), dans l'ordre. Absent tant que le serveur n'y a pas mis la région de départ. */
  regionsTraversees?: string[];
  /** Stats avancées et export de trace achetés (définitif, phase 23). */
  statsAvancees?: boolean;
  /** Cosmétiques achetés (identifiants du catalogue) : purement visuels, aucun effet de jeu. */
  cosmetiques?: string[];
  /** Catégorie de chaque col franchi (pignons de son badge). Absent des états d'avant la phase 11. */
  categoriesCols?: Record<string, CategorieCol>;
  /** D+ monté par col, par heure pleine, sur la fenêtre de l'Everesting : col → [heure, mètres][]. */
  everest?: Record<string, [number, number][]>;
  /** Derniers passages au sommet des cols HC, sur une semaine glissante : col → minute. */
  hcRecents?: Record<string, Minute>;
}

export type Motif =
  | "km"
  | "dplus"
  | "col"
  | "ville"
  | "achat-pack"
  | "gel"
  | "barre"
  | "equipement"
  | "cosmetique"
  | "ravito-auto"
  | "stats"
  | "depart"
  | "badge"
  | "defi"
  | "ligue";

export interface Transaction {
  t: Minute;
  motif: Motif;
  montant: number;
  detail?: string;
}

export type Evenement =
  | { t: Minute; type: "statut"; de: Statut; vers: Statut; energie: number }
  | { t: Minute; type: "ville"; id: string; nouvelle: boolean }
  | { t: Minute; type: "col"; id: string; categorie: CategorieCol; premier: boolean }
  /** Arrêt au pied d'un col fermé par la neige. */
  | { t: Minute; type: "colFerme"; id: string; itineraire: string }
  /** `distanceM` : compteur du coureur à l'arrivée (début exact de l'étape suivante de la file). */
  | { t: Minute; type: "arrivee"; itineraire: string; distanceM: number }
  | { t: Minute; type: "niveau"; niveau: number }
  | { t: Minute; type: "badge"; id: string; pignons: number }
  | { t: Minute; type: "defi"; defi: string; pignons: number }
  | { t: Minute; type: "manger"; aliment: "gel" | "barre"; energie: number; auto: boolean }
  | { t: Minute; type: "forme"; jusqua: Minute }
  /** Fringale sous ravito automatique, musette vide : le ravito ne peut plus rien faire. */
  | { t: Minute; type: "stockVide" };

export interface Resultat {
  etat: EtatCoureur;
  evenements: Evenement[];
  transactions: Transaction[];
}

/** Ce que l'observateur reçoit à chaque minute simulée (tests et invariants). */
export interface Instantane {
  t: Minute;
  statut: Statut;
  energie: number;
  estomac: number;
  vitesseKmh: number;
  pente: number;
  distanceM: number;
  /** Lieu du coureur (segment en cours, Lambert-93 en km) quand il roule : météo de l'itinéraire. */
  lieu?: { x: number; y: number; itineraire: string };
}
