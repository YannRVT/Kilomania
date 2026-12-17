// Carte (phase 27) : style vectoriel sombre, fondu vers la photo aérienne de l'IGN, trace découpée.
import assert from "node:assert/strict";
import { test } from "node:test";
import { opacitePhoto, styleCarte, VOILE_PHOTO, ZOOM_PHOTO } from "../app/src/styleCarte.ts";
import { C } from "../app/src/theme.ts";
import { positionSurTrace, traceAVenir, traceParcourue } from "../app/src/trace.ts";
import type { PointTrace } from "../serveur/routage.ts";

// Validateur officiel des styles MapLibre, installé avec l'app (pas de dépendance à la racine).
const SPEC = "../app/node_modules/@maplibre/maplibre-gl-style-spec/dist/index.mjs";
const { validateStyleMin } = (await import(SPEC)) as { validateStyleMin: (style: unknown) => { message: string }[] };

test("le style est valide pour MapLibre", () => {
  assert.deepEqual(validateStyleMin(styleCarte()).map((e) => e.message), []);
});

test("P27-C1 : en vue large, carte sombre aux couleurs de l'app, sans photo", () => {
  const s = styleCarte();
  const fond = s.layers.find((l) => l.id === "terres");
  assert.equal((fond?.paint as Record<string, unknown>)["background-color"], C.nuit);
  for (const z of [3, 6, 9, ZOOM_PHOTO.debut]) assert.equal(opacitePhoto(z), 0);
});

test("invariant : photo invisible sous le seuil, opaque au-dessus du seuil plus le fondu", () => {
  for (let z = 0; z <= 20; z += 0.25) {
    const o = opacitePhoto(z);
    if (z <= ZOOM_PHOTO.debut) assert.equal(o, 0, `zoom ${z}`);
    if (z >= ZOOM_PHOTO.fin) assert.equal(o, 1, `zoom ${z}`);
    assert.ok(o >= 0 && o <= 1);
    assert.ok(o >= opacitePhoto(z - 0.25), "le fondu ne revient jamais en arrière");
  }
  // Le style suit la même courbe que la fonction testée.
  const photo = styleCarte().layers.find((l) => l.id === "photo");
  assert.deepEqual((photo?.paint as Record<string, unknown>)["raster-opacity"], ["interpolate", ["linear"], ["zoom"], ZOOM_PHOTO.debut, 0, ZOOM_PHOTO.fin, 1]);
  const voile = styleCarte().layers.find((l) => l.id === "voile");
  assert.deepEqual((voile?.paint as Record<string, unknown>)["background-opacity"], ["interpolate", ["linear"], ["zoom"], ZOOM_PHOTO.debut, 0, ZOOM_PHOTO.fin, VOILE_PHOTO]);
});

test("P27-C2 : photo de l'IGN au zoom de la commune, noms des lieux par-dessus", () => {
  const s = styleCarte();
  assert.equal(opacitePhoto(13), 1);
  assert.match(JSON.stringify(s.sources.photo), /data\.geopf\.fr\/wmts.*ORTHOIMAGERY\.ORTHOPHOTOS/);
  const ids = s.layers.map((l) => l.id);
  for (const n of ["villages", "bourgs", "villes"]) assert.ok(ids.indexOf(n) > ids.indexOf("voile"), `${n} au-dessus de la photo`);
  for (const n of ["routes-majeures", "eau"]) assert.ok(ids.indexOf(n) < ids.indexOf("photo"), `${n} sous la photo`);
});

// Étape fictive en ligne droite : 5 points tous les 1 000 m.
const points: PointTrace[] = [0, 1, 2, 3, 4].map((i) => [2 + i * 0.01, 48, 100, i * 1000] as PointTrace);

test("P27-C3 : la trace parcourue et la trace à venir se rejoignent à la position du coureur", () => {
  for (const d of [0, 500, 1000, 2750, 4000]) {
    const faite = traceParcourue(points, d);
    const reste = traceAVenir(points, d);
    const ici = positionSurTrace(points, d);
    assert.deepEqual(faite.at(-1), ici, `fin du parcouru à ${d} m`);
    assert.deepEqual(reste[0], ici, `début de l'à-venir à ${d} m`);
    // Ensemble, elles couvrent tous les points de l'étape, sans en perdre ni en doubler.
    const tous = new Set([...faite, ...reste].map((p) => p.join(",")));
    for (const q of points) assert.ok(tous.has(`${q[0]},${q[1]}`), `point ${q[3]} m couvert à ${d} m`);
    assert.ok(faite.length >= 2 && reste.length >= 2, "deux lignes valides");
  }
});
