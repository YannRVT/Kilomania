// Hasard déterministe : tout tirage dépend d'une graine et de clés explicites,
// jamais de l'ordre des appels. Indispensable pour rejouer et découper la simulation.

/** Hache une suite d'entiers ou de chaînes en un entier 32 bits non signé. */
export function hacher(...cles: (number | string)[]): number {
  let h = 0x811c9dc5;
  for (const cle of cles) {
    const s = typeof cle === "number" ? cle.toString() : cle;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h ^= 0x2c; // séparateur
    h = Math.imul(h, 0x01000193);
  }
  // mélange final (murmur3 fmix)
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Nombre pseudo-aléatoire dans [0, 1) dérivé des clés. */
export function alea(...cles: (number | string)[]): number {
  return hacher(...cles) / 4294967296;
}

/** Générateur séquentiel (mulberry32), pour les comportements des profils simulés. */
export function generateur(graine: number): () => number {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function entre(u: number, [min, max]: readonly number[]): number {
  return min + u * (max - min);
}

function lisse(u: number): number {
  return u * u * (3 - 2 * u);
}

/** Bruit de valeur 2D lissé, dans [-1, 1]. */
export function bruit2D(graine: number, x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = lisse(x - xi);
  const fy = lisse(y - yi);
  const v = (i: number, j: number) => alea(graine, i, j) * 2 - 1;
  const a = v(xi, yi) + (v(xi + 1, yi) - v(xi, yi)) * fx;
  const b = v(xi, yi + 1) + (v(xi + 1, yi + 1) - v(xi, yi + 1)) * fx;
  return a + (b - a) * fy;
}

/** Bruit de valeur 1D lissé, dans [-1, 1]. */
export function bruit1D(graine: number, x: number): number {
  const xi = Math.floor(x);
  const f = lisse(x - xi);
  const a = alea(graine, xi) * 2 - 1;
  const b = alea(graine, xi + 1) * 2 - 1;
  return a + (b - a) * f;
}
