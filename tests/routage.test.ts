import assert from "node:assert/strict";
import { test } from "node:test";
import { chargerParametres } from "../simulateur/parametres.ts";
import { positionSurTrace } from "../serveur/jeu.ts";
import { altitudes, assembler, combler, decouper, detecterMontees, distanceM, lambert93, type LonLat, type PointTrace } from "../serveur/routage.ts";

const p = chargerParametres();

test("Lambert-93 : Notre-Dame de Paris tombe à environ (652,3 ; 6 861,9) km", () => {
  const { x, y } = lambert93([2.348787, 48.853402]);
  assert.ok(Math.abs(x - 652.3) < 1, `x = ${x}`);
  assert.ok(Math.abs(y - 6861.9) < 1, `y = ${y}`);
});

test("découpage : segments de 100 m dont la somme vaut la longueur du tracé", () => {
  const trace: LonLat[] = [
    [2.35, 48.85],
    [2.36, 48.851],
    [2.37, 48.86],
    [2.3701, 48.8601],
  ];
  let longueur = 0;
  for (let i = 1; i < trace.length; i++) longueur += distanceM(trace[i - 1], trace[i]);
  const { points, longueurs } = decouper(trace, 100);
  assert.equal(points.length, longueurs.length + 1);
  assert.ok(Math.abs(longueurs.reduce((a, b) => a + b, 0) - longueur) < 1e-6);
  assert.ok(longueurs.slice(0, -1).every((l) => Math.abs(l - 100) < 1e-9));
  assert.ok(longueurs.at(-1)! > 0 && longueurs.at(-1)! <= 101);
  // Hors des virages, chaque point est à 100 m (à vol d'oiseau) du précédent.
  assert.ok(Math.abs(distanceM(points[0], points[1]) - 100) < 0.01); // interpolation linéaire en degrés : écart < 1 cm
  assert.deepEqual(points.at(-1), trace.at(-1));
});

test("altitudes : les trous de données sont comblés par le voisin", () => {
  assert.deepEqual(combler([-99999, 10, -99999, 12]), [10, 10, 10, 12]);
});

test("montées : 2 km à 6 % donnent une côte classée ; un faux plat ne compte pas", () => {
  const longueurs = Array(60).fill(100);
  // 10 segments plats, 20 segments à 6 %, 30 segments de descente douce.
  const alt = [100];
  for (let i = 0; i < 60; i++) alt.push(alt.at(-1)! + (i < 10 ? 0 : i < 30 ? 6 : -2));
  const m = detecterMontees(alt, longueurs, p);
  assert.equal(m.length, 1);
  assert.equal(m[0].debut, 10);
  assert.equal(m[0].sommet, 30);
  assert.equal(m[0].categorie, "4");
  const plat = detecterMontees([100, 101, 102, 103, 104], [100, 100, 100, 100], p);
  assert.equal(plat.length, 0);
});

test("assemblage : la distance annoncée égale la somme des segments du moteur ; ville au dernier segment", () => {
  const trace: LonLat[] = [];
  for (let i = 0; i <= 40; i++) trace.push([2.35 + i * 0.001, 48.85]);
  const { points, longueurs } = decouper(trace, 100);
  const alt = points.map((_, i) => 100 + (i < 25 ? i * 6 : 150));
  const e = assembler("x", points, longueurs, alt, "78000", ["Côte de Test"], p);
  const somme = e.itineraire.segments.reduce((a, s) => a + s.longueurM, 0);
  assert.equal(e.distanceM, somme);
  assert.equal(e.points.at(-1)![3], somme);
  assert.equal(e.itineraire.segments.at(-1)!.ville, "78000");
  assert.equal(e.cols.length, 1);
  assert.equal(e.cols[0].nom, "Côte de Test");
  assert.ok(e.itineraire.segments.some((s) => s.sommet && s.col?.id === e.cols[0].id));
});

test("assemblage : une étape vers un point de la carte n'arrive dans aucune ville (pas de gain de ville)", () => {
  const trace: LonLat[] = [];
  for (let i = 0; i <= 20; i++) trace.push([2.35 + i * 0.001, 48.85]);
  const { points, longueurs } = decouper(trace, 100);
  const e = assembler("x", points, longueurs, points.map(() => 100), null, [], p);
  assert.ok(e.itineraire.segments.every((s) => s.ville === undefined));
});

test("position : toujours sur le tracé, au départ à 0 m et à l'arrivée au-delà", () => {
  const pts: PointTrace[] = [
    [2.35, 48.85, 0, 0],
    [2.36, 48.85, 0, 100],
    [2.36, 48.86, 0, 300],
  ];
  assert.deepEqual(positionSurTrace(pts, 0), [2.35, 48.85]);
  assert.deepEqual(positionSurTrace(pts, 1e9), [2.36, 48.86]);
  const milieu = positionSurTrace(pts, 50);
  assert.ok(Math.abs(milieu[0] - 2.355) < 1e-9 && milieu[1] === 48.85);
  const second = positionSurTrace(pts, 200);
  assert.ok(second[0] === 2.36 && Math.abs(second[1] - 48.855) < 1e-9);
});

test("altitudes : une erreur passagère de l'IGN (503) est réessayée ; une requête refusée (400) ne l'est pas", async () => {
  const fetchReel = globalThis.fetch;
  const statuts: number[] = [];
  const repondre = (sequence: number[]) => {
    globalThis.fetch = (async () => {
      const statut = sequence.shift()!;
      statuts.push(statut);
      return new Response(JSON.stringify({ elevations: [120, 130] }), { status: statut });
    }) as typeof fetch;
  };
  try {
    repondre([503, 200]);
    assert.deepEqual(await altitudes([[2.35, 48.85], [2.36, 48.85]]), [120, 130]);
    assert.deepEqual(statuts, [503, 200]);
    statuts.length = 0;
    repondre([400, 200]);
    await assert.rejects(altitudes([[2.35, 48.85], [2.36, 48.85]]), /indisponible \(400\)/);
    assert.deepEqual(statuts, [400]);
  } finally {
    globalThis.fetch = fetchReel;
  }
});
