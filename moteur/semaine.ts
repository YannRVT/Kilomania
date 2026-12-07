// Semaine de ligue : du lundi 0 h au dimanche 23 h 59, heure de Paris (heure d'été comprise).
// Calcul pur, sans base de fuseaux : la règle européenne suffit (dernier dimanche de mars et
// d'octobre, à 1 h UTC).
import type { Minute } from "./types.ts";

const MIN_PAR_JOUR = 1440;

/** Dernier dimanche du mois (mois 0 à 11), à 1 h UTC, en minutes depuis l'époque. */
function dernierDimanche1hUtc(annee: number, mois: number): Minute {
  const fin = new Date(Date.UTC(annee, mois + 1, 0));
  const jour = fin.getUTCDate() - fin.getUTCDay();
  return Date.UTC(annee, mois, jour, 1) / 60_000;
}

/** Décalage de Paris sur UTC (minutes) à l'instant t. */
export function decalageParis(t: Minute): number {
  const annee = new Date(t * 60_000).getUTCFullYear();
  return t >= dernierDimanche1hUtc(annee, 2) && t < dernierDimanche1hUtc(annee, 9) ? 120 : 60;
}

/** Bornes de la semaine de Paris qui contient t : [debut, fin[. */
export function semaineDe(t: Minute): { debut: Minute; fin: Minute } {
  // Lundi 0 h, heure de Paris, en « minutes locales » ; le 1er janvier 1970 était un jeudi.
  const local = t + decalageParis(t);
  const jour = Math.floor(local / MIN_PAR_JOUR);
  const lundiLocal = (jour - ((jour + 3) % 7)) * MIN_PAR_JOUR;
  const versUtc = (l: number) => {
    // Le décalage de l'instant voulu : on l'estime puis on le corrige une fois (changement d'heure).
    const u = l - decalageParis(l - 60);
    return l - decalageParis(u);
  };
  return { debut: versUtc(lundiLocal), fin: versUtc(lundiLocal + 7 * MIN_PAR_JOUR) };
}

/** Date ISO du lundi (heure de Paris) d'une semaine : identifiant lisible en base. */
export function idSemaine(debut: Minute): string {
  return new Date((debut + decalageParis(debut)) * 60_000).toISOString().slice(0, 10);
}
