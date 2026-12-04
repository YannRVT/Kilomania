// Lecteur d'altitudes BD ALTI local : indexation des dalles Lambert-93, interpolation, trous, zone absente.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { creerAltitudes, HorsCouverture, MAILLES, PAS_M } from "../serveur/altitudes.ts";
import { lambert93, type LonLat } from "../serveur/routage.ts";

const dossier = mkdtempSync(join(tmpdir(), "kilomania-alti-"));
after(() => rmSync(dossier, { recursive: true, force: true }));

/** Terrain plan connu : l'interpolation bilinéaire doit le restituer exactement, en tout point. */
const plan = (x: number, y: number) => 100 + 0.004 * (x - 650_000) + 0.002 * (y - 6_850_000);

/** Écrit la dalle (x mini, y maxi en km) remplie par f(x, y) aux centres des mailles. */
function ecrireDalle(xKm: number, yKm: number, f: (x: number, y: number) => number) {
  const d = new Float32Array(MAILLES * MAILLES);
  for (let l = 0; l < MAILLES; l++)
    for (let c = 0; c < MAILLES; c++) d[l * MAILLES + c] = f(xKm * 1000 + c * PAS_M, yKm * 1000 - l * PAS_M);
  writeFileSync(join(dossier, `${String(xKm).padStart(4, "0")}_${String(yKm).padStart(4, "0")}.f32`), new Uint8Array(d.buffer));
}

// Quatre dalles autour du coin (650 km, 6 850 km) ; Notre-Dame (≈ 652,3 ; 6 861,9) est dans 0650_6875.
for (const [x, y] of [[625, 6850], [650, 6850], [625, 6875], [650, 6875]]) ecrireDalle(x, y, plan);

/** Point lon/lat dont on connaît les coordonnées Lambert-93 (en m). */
const ici = (p: LonLat) => {
  const { x, y } = lambert93(p);
  return { x: x * 1000, y: y * 1000 };
};

test("altitudes : un terrain plan est restitué exactement, y compris entre deux mailles", () => {
  const alt = creerAltitudes(dossier);
  const points: LonLat[] = [[2.3488, 48.8534], [2.3501, 48.8529], [2.36, 48.86]];
  const z = alt(points);
  points.forEach((p, k) => {
    const { x, y } = ici(p);
    assert.ok(Math.abs(z[k] - plan(x, y)) < 0.01, `${p} : ${z[k]} au lieu de ${plan(x, y)}`);
  });
});

test("altitudes : à cheval sur quatre dalles (coin à 650 km, 6 850 km), la valeur reste continue", () => {
  const alt = creerAltitudes(dossier);
  // Points autour du coin commun : on cherche les lon/lat qui tombent à quelques mètres du coin.
  const coin: LonLat = [2.3, 48.75];
  const { x, y } = ici(coin);
  const dx = (650_000 - x) / 73_000; // ≈ degrés de longitude par mètre à cette latitude
  const dy = (6_850_000 - y) / 111_000;
  const pres: LonLat[] = [];
  for (const ox of [-12, -3, 3, 12]) for (const oy of [-12, -3, 3, 12]) pres.push([coin[0] + dx + ox / 73_000, coin[1] + dy + oy / 111_000]);
  const z = alt(pres);
  pres.forEach((p, k) => {
    const q = ici(p);
    assert.ok(Math.abs(q.x - 650_000) < 30 && Math.abs(q.y - 6_850_000) < 30, `point bien au coin : ${q.x}, ${q.y}`);
    assert.ok(Math.abs(z[k] - plan(q.x, q.y)) < 0.01, `${p} : ${z[k]} au lieu de ${plan(q.x, q.y)}`);
  });
});

test("altitudes : une maille sans valeur est ignorée, un point sans aucune valeur prend celle du voisin", () => {
  const d2 = mkdtempSync(join(tmpdir(), "kilomania-alti-"));
  try {
    const { x, y } = ici([2.3488, 48.8534]);
    // Trou de 100 m autour du point : ses 4 mailles voisines n'ont pas de valeur.
    const trou = (xm: number, ym: number) => (Math.abs(xm - x) < 50 && Math.abs(ym - y) < 50 ? NaN : 42);
    for (const [xk, yk] of [[650, 6875]]) {
      const dl = new Float32Array(MAILLES * MAILLES);
      for (let l = 0; l < MAILLES; l++) for (let c = 0; c < MAILLES; c++) dl[l * MAILLES + c] = trou(xk * 1000 + c * PAS_M, yk * 1000 - l * PAS_M);
      writeFileSync(join(d2, `0${xk}_${yk}.f32`), new Uint8Array(dl.buffer));
    }
    assert.deepEqual(creerAltitudes(d2)([[2.36, 48.86], [2.3488, 48.8534]]), [42, 42]);
  } finally {
    rmSync(d2, { recursive: true, force: true });
  }
});

test("altitudes : une zone dont la dalle n'a pas été importée est signalée (HorsCouverture)", () => {
  assert.throws(() => creerAltitudes(dossier)([[5.9, 45.9]]), HorsCouverture);
});
