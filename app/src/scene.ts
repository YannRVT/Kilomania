// Vue coureur (docs/DESIGN.md, « Vue coureur ») : description de la scène depuis l'état du coureur.
// Fonction pure : même état, même scène. Aucun import React Native : testé par node --test (tests/scene.test.ts).
import type { ColEtape, PointTrace } from "../../serveur/routage.ts";
import type { Aspect } from "./reglesCoureur.ts";

export type Moment = "aube" | "jour" | "crepuscule" | "nuit";
export type Terrain = "plat" | "vallonne" | "montee" | "descente";
export type Vent = "face" | "dos" | "travers" | null;

/** Bornes des moments de la journée, en minutes d'heure locale. */
export const MOMENTS = { aube: 5 * 60 + 30, jour: 8 * 60, crepuscule: 18 * 60 + 30, nuit: 21 * 60 } as const;
/** Pentes (%) qui font changer le décor. */
export const PENTES = { montee: 4, vallonne: 1.5, descente: -3 } as const;
/** Le panneau du col apparaît à cette distance du sommet (m), et reste un peu après. */
export const COL_AVANT_M = 1500;
export const COL_APRES_M = 200;
/** En dessous, le vent ne se voit pas dans la scène. */
export const VENT_VISIBLE_KMH = 20;

export interface EntreeScene {
  points: PointTrace[] | null;
  cols: ColEtape[];
  parcouruM: number;
  /** Minutes depuis minuit, heure locale du coureur. */
  heureLocaleMin: number;
  meteo: { pluie: boolean; neige: boolean; ventKmh: number; ventVersDeg: number };
  /** Cap de la route (degrés, 0 = nord). */
  cap: number;
  aspect: Aspect;
  vitesseKmh: number;
}

export interface Scene {
  moment: Moment;
  terrain: Terrain;
  pentePct: number;
  col: { nom: string; altitude: number } | null;
  pluie: boolean;
  neige: boolean;
  vent: Vent;
  tente: boolean;
  /** Vitesse de défilement des plans (km/h du coureur, 0 à l'arrêt). */
  defilementKmh: number;
}

export function moment(heureLocaleMin: number): Moment {
  const m = ((heureLocaleMin % 1440) + 1440) % 1440;
  if (m >= MOMENTS.nuit || m < MOMENTS.aube) return "nuit";
  if (m < MOMENTS.jour) return "aube";
  if (m < MOMENTS.crepuscule) return "jour";
  return "crepuscule";
}

/** Pente moyenne (%) sur les `fenetreM` mètres devant le coureur (derniers mètres une fois au bout). */
export function penteDevant(points: PointTrace[], d: number, fenetreM = 300): number {
  if (points.length < 2) return 0;
  const fin = points[points.length - 1][3];
  const a = Math.max(0, Math.min(d, fin - fenetreM));
  const b = Math.min(fin, a + fenetreM);
  if (b <= a) return 0;
  return ((altitudeA(points, b) - altitudeA(points, a)) / (b - a)) * 100;
}

function altitudeA(points: PointTrace[], d: number): number {
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1], points[i]];
    if (q[3] >= d) {
      const f = q[3] > p[3] ? (d - p[3]) / (q[3] - p[3]) : 0;
      return p[2] + (q[2] - p[2]) * f;
    }
  }
  return points[points.length - 1][2];
}

export function terrain(pentePct: number): Terrain {
  if (pentePct >= PENTES.montee) return "montee";
  if (pentePct <= PENTES.descente) return "descente";
  if (Math.abs(pentePct) >= PENTES.vallonne) return "vallonne";
  return "plat";
}

/** Col dont le sommet approche (ou vient d'être passé) : son panneau est dans la scène. */
export function colEnVue(cols: ColEtape[], d: number): ColEtape | null {
  return cols.find((c) => c.sommetM - d <= COL_AVANT_M && d - c.sommetM <= COL_APRES_M) ?? null;
}

/** Vent ressenti par le coureur : de face si le vent souffle vers lui, de dos s'il le pousse. */
export function ventRessenti(cap: number, ventVersDeg: number, ventKmh: number): Vent {
  if (ventKmh < VENT_VISIBLE_KMH) return null;
  const ecart = Math.abs(((ventVersDeg - cap + 540) % 360) - 180); // 0 : même sens que le coureur
  if (ecart <= 45) return "dos";
  if (ecart >= 135) return "face";
  return "travers";
}

export function scene(e: EntreeScene): Scene {
  const tente = e.aspect === "tente";
  const pentePct = e.points ? penteDevant(e.points, e.parcouruM) : 0;
  const col = e.points ? colEnVue(e.cols, e.parcouruM) : null;
  return {
    moment: tente ? "nuit" : moment(e.heureLocaleMin),
    // Près d'un sommet, la montagne est là même si la pente fléchit au replat.
    terrain: col && terrain(pentePct) !== "descente" ? "montee" : terrain(pentePct),
    pentePct: Math.round(pentePct * 10) / 10,
    col: col && { nom: col.nom, altitude: Math.round(col.altitude) },
    pluie: e.meteo.pluie && !e.meteo.neige,
    neige: e.meteo.neige,
    vent: ventRessenti(e.cap, e.meteo.ventVersDeg, e.meteo.ventKmh),
    tente,
    defilementKmh: e.aspect === "roule" || e.aspect === "fringale" ? Math.max(0, e.vitesseKmh) : 0,
  };
}

/** Heure locale du coureur (minutes depuis minuit) à l'instant `t` (ms), selon son décalage horaire. */
export const heureLocale = (tMs: number, decalageHoraireMin: number) => (((Math.floor(tMs / 60_000) + decalageHoraireMin) % 1440) + 1440) % 1440;

/** Dimensions du dessin de la scène (unités du SVG) et bande où se trouve le coureur (casque → roue). */
export const DESSIN = { largeur: 400, hauteur: 700, coureurHaut: 440, coureurBas: 660 } as const;

/**
 * Fenêtre du dessin à montrer dans une zone de `w` × `h` points, sans déformer : calée en bas (la route et le
 * coureur au-dessus du panneau), coupée sur les côtés si la zone est étroite, et jamais plus basse que la bande
 * du coureur — quand la place manque, la fenêtre s'élargit au lieu de lui couper la tête.
 */
export function cadrageScene(w: number, h: number): { x: number; y: number; largeur: number; hauteur: number } {
  const { largeur: L, hauteur: H, coureurHaut } = DESSIN;
  if (w <= 0 || h <= 0) return { x: 0, y: 0, largeur: L, hauteur: H };
  const ratio = h / w;
  let vbL: number = L;
  let vbH = L * ratio;
  if (vbH > H) [vbH, vbL] = [H, H / ratio];
  if (vbH < H - coureurHaut) [vbH, vbL] = [H - coureurHaut, (H - coureurHaut) / ratio];
  return { x: (L - vbL) / 2, y: H - vbH, largeur: vbL, hauteur: vbH };
}
