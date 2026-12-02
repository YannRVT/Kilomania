// Monde synthétique pour le simulateur : un plan infini avec un relief doux, des cols
// placés sur une grille (un même col est retrouvé si on repasse dans sa cellule) et une
// ville par cellule de villeCelluleKm. En production, les itinéraires viendront du routeur
// et de BD ALTI ; le moteur ne voit que des segments, il ne fait pas la différence.
import { alea, bruit1D, bruit2D, hacher } from "../moteur/alea.ts";
import type { CategorieCol, Parametres } from "../moteur/parametres.ts";
import type { Itineraire, Segment } from "../moteur/types.ts";

const RAD = Math.PI / 180;

export interface Point {
  x: number;
  y: number;
  cap: number;
}

export function creerMonde(graine: number, p: Parametres) {
  const m = p.monde;
  const g1 = hacher(graine, "relief1");
  const g2 = hacher(graine, "relief2");

  const altitude = (x: number, y: number) =>
    m.altitudeBaseM +
    m.reliefAmplitudesM[0] * bruit2D(g1, x / m.reliefLongueursKm[0], y / m.reliefLongueursKm[0]) +
    m.reliefAmplitudesM[1] * bruit2D(g2, x / m.reliefLongueursKm[1], y / m.reliefLongueursKm[1]);

  const cellule = (x: number, y: number, taille: number) => `${Math.floor(x / taille)}:${Math.floor(y / taille)}`;

  const colDeCellule = (cle: string): { id: string; categorie: CategorieCol } | null => {
    if (alea(graine, "col?", cle) >= m.colProbabilite) return null;
    let u = alea(graine, "colcat", cle);
    const cats = Object.entries(m.colCategories) as [CategorieCol, { part: number }][];
    for (const [categorie, def] of cats) {
      if (u < def.part) return { id: `col:${cle}`, categorie };
      u -= def.part;
    }
    return { id: `col:${cle}`, categorie: cats[cats.length - 1][0] };
  };

  /** Génère une étape d'environ distanceKm depuis `depart`, dans la direction `cap`. */
  function etape(id: string, depart: Point, cap: number, distanceKm: number): Itineraire {
    const segments: Segment[] = [];
    const L = m.segmentM;
    const gMeandre = hacher(graine, "meandre", id);
    let x = depart.x;
    let y = depart.y;
    let parcouruM = 0;
    let villeCourante = cellule(x, y, m.villeCelluleKm);
    let colCourant = cellule(x, y, m.colCelluleKm);
    const colsPris = new Set<string>();

    const pousser = (pente: number, capSeg: number, extra: Partial<Segment> = {}) => {
      segments.push({ longueurM: L, pente, altitude: altitude(x, y), x, y, cap: capSeg, ...extra });
      x += (L / 1000) * Math.sin(capSeg * RAD);
      y += (L / 1000) * Math.cos(capSeg * RAD);
      parcouruM += L;
      const v = cellule(x, y, m.villeCelluleKm);
      if (v !== villeCourante) {
        segments[segments.length - 1].ville = `ville:${v}`;
        villeCourante = v;
      }
    };

    while (parcouruM < distanceKm * 1000) {
      const capSeg = (cap + m.meandreDeg * bruit1D(gMeandre, parcouruM / 10_000) + 360) % 360;
      const c = cellule(x, y, m.colCelluleKm);
      if (c !== colCourant) {
        colCourant = c;
        const col = colDeCellule(c);
        if (col && !colsPris.has(col.id)) {
          colsPris.add(col.id);
          const def = m.colCategories[col.categorie];
          const n = Math.round((def.longueurKm * 1000) / L);
          for (let i = 0; i < n; i++) pousser(def.pentePct, capSeg, { col, sommet: i === n - 1 });
          for (let i = 0; i < n; i++) pousser(-def.pentePct, capSeg);
          continue;
        }
      }
      const pente = ((altitude(x + (L / 1000) * Math.sin(capSeg * RAD), y + (L / 1000) * Math.cos(capSeg * RAD)) - altitude(x, y)) / L) * 100;
      pousser(pente, capSeg);
    }
    // La destination est une ville.
    segments[segments.length - 1].ville = `ville:${cellule(x, y, m.villeCelluleKm)}`;
    return { id, segments };
  }

  return { etape, altitude };
}

export type Monde = ReturnType<typeof creerMonde>;

/** Point d'arrivée d'un itinéraire. */
export function fin(it: Itineraire): Point {
  const s = it.segments[it.segments.length - 1];
  return {
    x: s.x + (s.longueurM / 1000) * Math.sin(s.cap * RAD),
    y: s.y + (s.longueurM / 1000) * Math.cos(s.cap * RAD),
    cap: s.cap,
  };
}
