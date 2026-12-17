// Règles du coureur sur la carte (docs/DESIGN.md, « Coureur ») : orientation, aspect selon le statut,
// passage au point en vue large. Aucun import React Native : testé par node --test (tests/coureur-carte.test.ts).
import type { PointTrace } from "../../serveur/routage.ts";

/** En dessous de ce zoom, le coureur est un simple point ; au-dessus, un pictogramme de cycliste. */
export const ZOOM_PICTO = 10;

export type Aspect = "roule" | "fringale" | "pied" | "tente";

/** Un seul aspect par statut du moteur ; un statut inconnu montre le coureur pied à terre. */
export function aspectCoureur(statut: string): Aspect {
  switch (statut) {
    case "roule":
      return "roule";
    case "fringale":
      return "fringale";
    case "nuit":
      return "tente";
    default:
      // pause, repos, neige, arrive : à l'arrêt, à côté du vélo.
      return "pied";
  }
}

/** Le cycliste pédale s'il avance et que l'utilisateur n'a pas demandé moins d'animations. */
export const pedale = (aspect: Aspect, reduireAnimations: boolean) => !reduireAnimations && (aspect === "roule" || aspect === "fringale");

/** Le cycliste se dessine en pictogramme à partir de `ZOOM_PICTO`, sinon en point. */
export const enPictogramme = (zoom: number) => zoom >= ZOOM_PICTO;

const rad = (x: number) => (x * Math.PI) / 180;

/** Cap en degrés (0 = nord, sens horaire) d'un point à un autre. */
export function capEntre(a: [number, number], b: [number, number]): number {
  const [l1, p1, l2, p2] = [rad(a[0]), rad(a[1]), rad(b[0]), rad(b[1])];
  const y = Math.sin(l2 - l1) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(l2 - l1);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Cap du segment de trace où se trouve le coureur, à `d` mètres du départ (dernier segment une fois arrivé). */
export function capSurTrace(points: PointTrace[], d: number): number {
  if (points.length < 2) return 0;
  let i = 0;
  while (i < points.length - 2 && points[i + 1][3] <= d) i++;
  // Segments de longueur nulle (points répétés) : on cherche le suivant qui avance.
  let j = i + 1;
  while (j < points.length - 1 && points[j][0] === points[i][0] && points[j][1] === points[i][1]) j++;
  return capEntre([points[i][0], points[i][1]], [points[j][0], points[j][1]]);
}

/** Rotation à l'écran : le cap de la route moins l'orientation de la carte. */
export const rotationEcran = (cap: number, orientationCarte: number) => (((cap - orientationCarte) % 360) + 360) % 360;
