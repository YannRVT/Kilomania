// Altitudes du terrain tirées de la BD ALTI® 25 m de l'IGN, stockée sur la machine du serveur
// (préparée une fois par `npm run import-altitudes`) : le jeu ne dépend d'aucun service en ligne
// pour calculer pentes, D+ et cols.
//
// Grille Lambert-93 au pas de 25 m : le centre de chaque maille tombe sur un multiple de 25 m.
// Une dalle couvre 1 000 × 1 000 mailles (25 km de côté) ; elle porte, comme chez l'IGN, le nom
// de sa maille en haut à gauche, en km : `0700_6625` = x de 700 000 à 724 975 m, y de 6 600 025
// à 6 625 000 m. Fichier `<nom>.f32` : 1 000 000 flottants 32 bits petit-boutistes, ligne par
// ligne du nord au sud, NaN là où l'IGN n'a pas de valeur (mer, hors de France).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { combler, HorsCouverture, lambert93, type LonLat } from "./routage.ts";

export { HorsCouverture };

export const PAS_M = 25;
export const MAILLES = 1000;
const OCTETS_DALLE = MAILLES * MAILLES * 4;

/** Nom de la dalle (x mini, y maxi en km, sur 4 chiffres) qui contient la maille (i, j) = (x/25, y/25). */
function dalleDe(i: number, j: number): { nom: string; col: number; ligne: number } {
  const di = Math.floor(i / MAILLES);
  const dj = Math.floor((j - 1) / MAILLES) + 1;
  const km = (n: number) => String((n * MAILLES * PAS_M) / 1000).padStart(4, "0");
  return { nom: `${km(di)}_${km(dj)}`, col: i - di * MAILLES, ligne: dj * MAILLES - j };
}

/** Lit une dalle `.f32` ; null si le fichier n'existe pas. */
export function lireDalle(chemin: string): Float32Array | null {
  let b: Buffer;
  try {
    b = readFileSync(chemin);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
  if (b.length !== OCTETS_DALLE) throw new Error(`Dalle d'altitude abîmée : ${chemin} (${b.length} octets).`);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}

/**
 * Lecteur d'altitudes sur le dossier de dalles. Interpolation bilinéaire entre les 4 mailles
 * voisines (les mailles sans valeur sont ignorées) ; les trous restants sont comblés par le
 * voisin sur le tracé. Les dalles lues restent en mémoire (au plus `dallesEnMemoire`, 4 Mo chacune).
 * Lève HorsCouverture si une dalle manque : la zone n'a pas été importée.
 */
export function creerAltitudes(dossier: string, dallesEnMemoire = 64): (points: LonLat[]) => number[] {
  const cache = new Map<string, Float32Array>();

  function dalle(nom: string): Float32Array {
    const d = cache.get(nom);
    if (d) {
      cache.delete(nom); // plus récemment utilisée : en fin de file
      cache.set(nom, d);
      return d;
    }
    const lue = lireDalle(join(dossier, `${nom}.f32`));
    if (!lue) throw new HorsCouverture(`Altitudes absentes pour la dalle ${nom} (dossier ${dossier}) : lancer npm run import-altitudes.`);
    if (cache.size >= dallesEnMemoire) cache.delete(cache.keys().next().value!);
    cache.set(nom, lue);
    return lue;
  }

  const maille = (i: number, j: number): number => {
    const { nom, col, ligne } = dalleDe(i, j);
    return dalle(nom)[ligne * MAILLES + col];
  };

  function altitude(p: LonLat): number {
    const { x, y } = lambert93(p);
    const fi = (x * 1000) / PAS_M;
    const fj = (y * 1000) / PAS_M;
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const tx = fi - i;
    const ty = fj - j;
    let somme = 0;
    let poids = 0;
    for (const [di, dj, w] of [
      [0, 0, (1 - tx) * (1 - ty)],
      [1, 0, tx * (1 - ty)],
      [0, 1, (1 - tx) * ty],
      [1, 1, tx * ty],
    ]) {
      if (w === 0) continue;
      const z = maille(i + di, j + dj);
      if (Number.isNaN(z)) continue;
      somme += w * z;
      poids += w;
    }
    return poids > 0 ? somme / poids : NaN;
  }

  return (points) => combler(points.map(altitude));
}
