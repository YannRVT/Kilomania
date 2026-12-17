// Coureur sur la carte (phase 28) : orientation, aspect selon le statut, point en vue large.
import assert from "node:assert/strict";
import { test } from "node:test";
import { aspectCoureur, capEntre, capSurTrace, enPictogramme, pedale, rotationEcran, ZOOM_PICTO } from "../app/src/reglesCoureur.ts";
import type { PointTrace } from "../serveur/routage.ts";

const proche = (a: number, b: number, tol = 1) => assert.ok(Math.abs(((a - b + 540) % 360) - 180) <= tol, `${a} ≈ ${b}`);

test("cap : nord 0°, est 90°, sud 180°, ouest 270°", () => {
  proche(capEntre([2, 48], [2, 48.01]), 0);
  proche(capEntre([2, 48], [2.01, 48]), 90);
  proche(capEntre([2, 48], [2, 47.99]), 180);
  proche(capEntre([2, 48], [1.99, 48]), 270);
});

// Étape en L : 1 000 m vers l'est, puis 1 000 m vers le nord.
const L: PointTrace[] = [
  [2, 48, 100, 0],
  [2.0134, 48, 100, 1000],
  [2.0134, 48.009, 100, 2000],
];

test("P28-C1 / invariant : le cycliste prend le cap du segment où il se trouve", () => {
  for (const d of [0, 400, 999]) proche(capSurTrace(L, d), 90);
  for (const d of [1000, 1500, 2000, 2600]) proche(capSurTrace(L, d), 0);
  // Point répété (pause du routeur) : le cap reste celui de la route, pas 0 par défaut.
  const repete: PointTrace[] = [L[0], L[0], L[1]];
  proche(capSurTrace(repete, 0), 90);
});

test("rotation à l'écran : la carte tournée de 90° fait tourner le cycliste d'autant en sens inverse", () => {
  assert.equal(rotationEcran(90, 0), 90);
  assert.equal(rotationEcran(90, 90), 0);
  assert.equal(rotationEcran(10, 350), 20);
});

test("P28-C2 à C4 / invariant : un seul aspect par statut", () => {
  const attendu: Record<string, string> = { roule: "roule", fringale: "fringale", pause: "pied", repos: "pied", neige: "pied", arrive: "pied", nuit: "tente" };
  for (const [statut, aspect] of Object.entries(attendu)) {
    assert.equal(aspectCoureur(statut), aspect, statut);
    assert.equal(aspectCoureur(statut), aspectCoureur(statut), "toujours le même");
  }
});

test("P28-C1 / C6 : il pédale en roulant, sauf avec « Réduire les animations »", () => {
  assert.equal(pedale("roule", false), true);
  assert.equal(pedale("fringale", false), true);
  assert.equal(pedale("roule", true), false);
  for (const a of ["pied", "tente"] as const) assert.equal(pedale(a, false), false);
});

test("en vue large, le coureur redevient un point", () => {
  assert.equal(enPictogramme(ZOOM_PICTO - 0.1), false);
  assert.equal(enPictogramme(ZOOM_PICTO), true);
  assert.equal(enPictogramme(15), true);
});
