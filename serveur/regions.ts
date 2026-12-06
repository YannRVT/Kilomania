// Région administrative d'un point de la métropole, d'après les contours simplifiés de config/regions.json
// (code INSEE → anneaux [lon, lat], précision ≈ 2 km). Sert à marquer les régions traversées sur les étapes.
import contours from "../config/regions.json" with { type: "json" };
import type { LonLat } from "./routage.ts";

type Anneau = [number, number][];
const CONTOURS = contours as unknown as Record<string, Anneau[]>;

const REGIONS = Object.entries(CONTOURS).map(([code, anneaux]) => {
  const tous = anneaux.flat();
  const lons = tous.map((q) => q[0]);
  const lats = tous.map((q) => q[1]);
  return { code, anneaux, boite: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)] };
});

function dans(a: Anneau, [x, y]: LonLat): boolean {
  let dedans = false;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [xi, yi] = a[i];
    const [xj, yj] = a[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}

/** Code INSEE de la région qui contient le point ; null hors de la métropole (mer, étranger). */
export function regionDe(q: LonLat): string | null {
  for (const r of REGIONS) {
    const [o, s, e, n] = r.boite;
    if (q[0] < o || q[0] > e || q[1] < s || q[1] > n) continue;
    if (r.anneaux.some((a) => dans(a, q))) return r.code;
  }
  return null;
}
