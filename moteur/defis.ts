// Défis quotidiens : 3 par jour local (un facile, un moyen, un dur), tirés de façon déterministe,
// remplacés à minuit qu'ils soient réussis ou non. Cibles adaptées au niveau 1 pendant la première semaine.
// Paramètres : config/parametres.json, section defis.
import { generateur, hacher } from "./alea.ts";
import type { Parametres } from "./parametres.ts";
import type { EtatCoureur, Minute } from "./types.ts";

export type TypeDefi = "km" | "kmAvantMidi" | "dplus" | "villes" | "cols";
export const DIFFICULTES = ["facile", "moyen", "dur"] as const;

export interface Defi {
  type: TypeDefi;
  cible: number;
  pignons: number;
  /** Km, mètres, villes ou cols depuis minuit (km avant midi : figé à midi). */
  progres: number;
  reussi: boolean;
}

export interface DefisDuJour {
  jour: number;
  debutant: boolean;
  /** Compteurs du coureur à minuit. */
  depart: { distanceM: number; dplusM: number; villes: number };
  /** Passages de cols depuis minuit (y compris les repassages). */
  cols: number;
  liste: Defi[];
}

const MIN_PAR_JOUR = 1440;

/** Pendant la première semaine (ou, pour un coureur d'avant cette règle, au niveau 1 ou 2). */
function debutant(e: EtatCoureur, jour: number, p: Parametres): boolean {
  if (e.debut === undefined) return e.niveau <= 2;
  return jour - Math.floor((e.debut + e.decalageHoraireMin) / MIN_PAR_JOUR) < p.defis.joursDebutant;
}

/** Tire les défis du jour : trois types différents, un par difficulté. */
export function tirerDefis(e: EtatCoureur, jour: number, p: Parametres): DefisDuJour {
  const deb = debutant(e, jour, p);
  const types = Object.keys(p.defis.cibles) as TypeDefi[];
  const u = generateur(hacher("defis", jour, e.debut ?? 0));
  const melange = types.map((t) => [u(), t] as const).sort((a, b) => a[0] - b[0]).map(([, t]) => t);
  return {
    jour,
    debutant: deb,
    depart: { distanceM: e.distanceM, dplusM: e.dplusM, villes: e.villesVisitees.length },
    cols: 0,
    liste: DIFFICULTES.map((d, i) => {
      const type = melange[i];
      return { type, cible: p.defis.cibles[type][deb ? "debutant" : "normal"][i], pignons: p.defis.pignons[d], progres: 0, reussi: false };
    }),
  };
}

function progres(e: EtatCoureur, d: DefisDuJour, type: TypeDefi): number | null {
  switch (type) {
    case "km":
      return (e.distanceM - d.depart.distanceM) / 1000;
    case "kmAvantMidi": {
      const minute = (((e.t + e.decalageHoraireMin) % MIN_PAR_JOUR) + MIN_PAR_JOUR) % MIN_PAR_JOUR;
      return minute < 12 * 60 ? (e.distanceM - d.depart.distanceM) / 1000 : null;
    }
    case "dplus":
      return e.dplusM - d.depart.dplusM;
    case "villes":
      return e.villesVisitees.length - d.depart.villes;
    case "cols":
      return d.cols;
  }
}

/** Intitulé d'un défi, pour l'app et le journal des pignons. */
export function intituleDefi(type: TypeDefi, cible: number): string {
  const n = cible.toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ");
  switch (type) {
    case "km":
      return `Rouler ${n} km aujourd'hui`;
    case "kmAvantMidi":
      return `Rouler ${n} km avant midi`;
    case "dplus":
      return `Monter ${n} m de D+`;
    case "villes":
      return cible > 1 ? `Découvrir ${n} nouvelles villes` : "Découvrir une nouvelle ville";
    case "cols":
      return cible > 1 ? `Franchir ${n} cols` : "Franchir un col";
  }
}

/** Met à jour la progression ; renvoie les défis qui viennent d'être réussis. */
export function avancerDefis(e: EtatCoureur, t: Minute): Defi[] {
  const d = e.defis;
  if (!d) return [];
  const reussis: Defi[] = [];
  for (const x of d.liste) {
    if (x.reussi) continue;
    const v = progres({ ...e, t }, d, x.type);
    if (v === null) continue;
    x.progres = Math.max(x.progres, v);
    if (x.progres >= x.cible) {
      x.reussi = true;
      reussis.push(x);
    }
  }
  return reussis;
}
