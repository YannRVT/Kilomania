// Vue coureur (phase 29) : la scène ne dépend que de l'état du coureur.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cadrageScene, colEnVue, DESSIN, heureLocale, moment, penteDevant, scene, terrain, ventRessenti, type EntreeScene } from "../app/src/scene.ts";
import type { ColEtape, PointTrace } from "../serveur/routage.ts";

// Étape : 2 km de plat à 200 m, puis 3 km de montée à 6 % jusqu'au col (380 m), puis 1 km de descente.
const points: PointTrace[] = [
  [6, 45, 200, 0],
  [6.01, 45, 200, 2000],
  [6.02, 45, 380, 5000],
  [6.03, 45, 330, 6000],
];
const col: ColEtape = { id: "c", nom: "Col du Test", categorie: "3", longueurM: 3000, pentePct: 6, altitude: 380, sommetM: 5000 } as ColEtape;

const base: EntreeScene = {
  points,
  cols: [col],
  parcouruM: 500,
  heureLocaleMin: 12 * 60,
  meteo: { pluie: false, neige: false, ventKmh: 5, ventVersDeg: 0 },
  cap: 90,
  aspect: "roule",
  vitesseKmh: 24,
};

test("P29-C2 : champs sur le plat, montée vers la montagne dans le col", () => {
  assert.equal(scene(base).terrain, "plat");
  assert.equal(scene({ ...base, parcouruM: 3000 }).terrain, "montee");
  assert.equal(Math.round(penteDevant(points, 3000)), 6);
  assert.equal(terrain(-6), "descente");
  assert.equal(terrain(2), "vallonne");
});

test("P29-C3 : le panneau du col apparaît à l'approche du sommet, avec nom et altitude", () => {
  assert.equal(scene({ ...base, parcouruM: 3000 }).col, null);
  assert.deepEqual(scene({ ...base, parcouruM: 4000 }).col, { nom: "Col du Test", altitude: 380 });
  assert.deepEqual(scene({ ...base, parcouruM: 5100 }).col?.nom, "Col du Test");
  assert.equal(colEnVue([col], 5300), null);
});

test("P29-C4 : le ciel suit l'heure locale du coureur", () => {
  assert.equal(moment(6 * 60), "aube");
  assert.equal(moment(13 * 60), "jour");
  assert.equal(moment(20 * 60), "crepuscule");
  assert.equal(moment(23 * 60), "nuit");
  assert.equal(moment(3 * 60), "nuit");
  // 4 h 30 UTC = 5 h 30 à Paris l'hiver (décalage +60 min) : l'aube.
  assert.equal(moment(heureLocale(Date.UTC(2026, 11, 17, 4, 30), 60)), "aube");
});

test("P29-C5 : pluie et vent de face visibles", () => {
  assert.equal(scene({ ...base, meteo: { ...base.meteo, pluie: true } }).pluie, true);
  // Coureur vers l'est (90°), vent soufflant vers l'ouest (270°) : de face.
  assert.equal(ventRessenti(90, 270, 30), "face");
  assert.equal(ventRessenti(90, 90, 30), "dos");
  assert.equal(ventRessenti(90, 0, 30), "travers");
  assert.equal(ventRessenti(90, 270, 10), null, "vent faible, rien à voir");
  // La neige remplace la pluie.
  const s = scene({ ...base, meteo: { ...base.meteo, pluie: true, neige: true } });
  assert.deepEqual([s.pluie, s.neige], [false, true]);
});

test("P29-C6 : coureur qui dort, tente sous un ciel de nuit, même en plein après-midi local", () => {
  const s = scene({ ...base, aspect: "tente", heureLocaleMin: 14 * 60 });
  assert.equal(s.tente, true);
  assert.equal(s.moment, "nuit");
  assert.equal(s.defilementKmh, 0);
});

test("P29-C7 : à l'arrêt ou pied à terre, rien ne défile", () => {
  assert.equal(scene(base).defilementKmh, 24);
  assert.equal(scene({ ...base, aspect: "pied" }).defilementKmh, 0);
});

test("invariant : même état, même scène (et l'entrée n'est pas modifiée)", () => {
  const copie = structuredClone(base);
  for (let d = 0; d <= 6000; d += 250) {
    for (const h of [0, 330, 600, 1110, 1300]) {
      const e = { ...base, parcouruM: d, heureLocaleMin: h };
      assert.deepEqual(scene(e), scene(structuredClone(e)));
    }
  }
  assert.deepEqual(base, copie);
});

test("cadrage : le coureur est entier au-dessus du panneau, quelle que soit la place laissée", () => {
  // Zones d'écran (pt) : plein écran, panneau replié, panneau déplié, très peu de place, écran large.
  for (const [w, h] of [[390, 844], [390, 400], [390, 206], [390, 90], [430, 300], [1024, 600]]) {
    const c = cadrageScene(w, h);
    assert.ok(Math.abs(c.largeur / c.hauteur - w / h) < 1e-9, `pas de déformation (${w}×${h})`);
    assert.ok(c.y <= DESSIN.coureurHaut && c.y + c.hauteur >= DESSIN.coureurBas, `coureur entier (${w}×${h})`);
    assert.equal(c.y + c.hauteur, DESSIN.hauteur, "calé en bas");
    assert.ok(Math.abs(c.x + c.largeur / 2 - DESSIN.largeur / 2) < 1e-9, "centré");
  }
  // Assez de place : rien d'élargi, on remplit la largeur du dessin (ou moins) sans vide sur les côtés.
  assert.ok(cadrageScene(390, 400).largeur <= DESSIN.largeur);
});
