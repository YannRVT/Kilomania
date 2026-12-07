// Ligues : récompense et résultat d'un rang en fin de semaine (paramètres : section ligues).
// Pur : le serveur s'en sert pour régler les groupes, le simulateur pour l'économie.
import type { Parametres } from "./parametres.ts";

export type Palier = "bronze" | "argent" | "or" | "platine" | "diamant";
export type Resultat = "monte" | "reste" | "descend";

/** Taille des zones de montée et de descente : 5, moins dans un petit groupe (jamais de chevauchement). */
export function tailleZone(n: number, p: Parametres): number {
  return Math.min(p.ligues.zone, Math.floor(n / 2));
}

/** Résultat d'un rang (1 = premier) dans un groupe de n ; on ne monte pas au-dessus de Diamant ni ne descend sous Bronze. */
export function resultat(rang: number, n: number, palier: Palier, p: Parametres): Resultat {
  const z = tailleZone(n, p);
  const paliers = p.ligues.paliers as Palier[];
  const i = paliers.indexOf(palier);
  if (rang <= z && i < paliers.length - 1) return "monte";
  if (rang > n - z && i > 0) return "descend";
  return "reste";
}

export function palierSuivant(palier: Palier, r: Resultat, p: Parametres): Palier {
  const paliers = p.ligues.paliers as Palier[];
  const i = paliers.indexOf(palier) + (r === "monte" ? 1 : r === "descend" ? -1 : 0);
  return paliers[Math.max(0, Math.min(paliers.length - 1, i))];
}

/** Pignons d'un rang : du maximum du palier (premier) au minimum (dernier), en courbe (le haut du classement compte). */
export function recompense(rang: number, n: number, palier: Palier, p: Parametres): number {
  const [min, max] = p.ligues.recompenses[palier];
  const f = n > 1 ? (rang - 1) / (n - 1) : 0;
  return Math.round((min + (max - min) * (1 - f) ** 2) / 10) * 10;
}

/** Récompense moyenne d'un palier sur tous les rangs d'un groupe plein (simulateur). */
export function recompenseMoyenne(palier: Palier, p: Parametres): number {
  const n = p.ligues.groupeMax;
  let s = 0;
  for (let r = 1; r <= n; r++) s += recompense(r, n, palier, p);
  return s / n;
}
