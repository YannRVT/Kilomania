// P5-C2 : un joueur ajoute 3 étapes en file, il les voit listées dans l'ordre et enchaînées sur la carte.
// P5-C3 : une 4e étape est refusée avec la limite de 3.
import assert from "node:assert/strict";
import { test } from "node:test";
import { coureurAvecFile, distanceM, enFile, etapesEnBase, EVREUX, iso, T0 } from "./aides.ts";

const pt = (q: number[]) => ({ lon: q[0], lat: q[1] });

test("P5-C2 : 3 étapes en file, dans l'ordre, chacune partant de l'arrivée de la précédente", async () => {
  const j = await coureurAvecFile();
  const e = (await j.appel("GET", "/etat", undefined, iso(T0 + 10 * 60_000))).corps;
  assert.match(e.etape.arrivee.nom, /Versailles/);
  assert.deepEqual(
    e.file.map((f: { arrivee: { nom: string } }) => f.arrivee.nom),
    ["Rambouillet", "Chartres", "Dreux"],
  );
  assert.equal(e.itineraire.fileMax, 3);
  // Enchaînement : chaque tracé commence là où finit le précédent (à l'accroche routière près).
  const chaine = [e.etape, ...e.file];
  for (let i = 1; i < chaine.length; i++) {
    const d = distanceM(pt(chaine[i - 1].points.at(-1)), pt(chaine[i].points[0]));
    assert.ok(d < 30, `${chaine[i].arrivee.nom} part à ${Math.round(d)} m de l'arrivée précédente`);
  }
  // Heures d'arrivée prévues croissantes.
  const heures = chaine.map((x: { arriveePrevue: string }) => Date.parse(x.arriveePrevue));
  assert.ok(heures.every((h: number, i: number) => i === 0 || h > heures[i - 1]), JSON.stringify(heures));
});

test("P5-C2 : à l'arrivée, l'étape suivante de la file démarre ; distance annoncée = distance parcourue", async () => {
  const j = await coureurAvecFile();
  const e0 = (await j.appel("GET", "/etat", undefined, iso(T0))).corps;
  const arriveeVersailles = Date.parse(e0.etape.arriveePrevue);
  const e = (await j.appel("GET", "/etat", undefined, iso(arriveeVersailles + 30 * 60_000))).corps;
  assert.match(e.etape.arrivee.nom, /Rambouillet/);
  assert.equal(e.file.length, 2);
  assert.equal(e.coureur.statut, "roule");
  assert.ok(Math.abs(e.coureur.distanceTotaleM - (e0.etape.distanceM + e.etape.parcouruM)) < 1);
  assert.deepEqual(
    (await etapesEnBase(j.id)).filter((x) => x.statut !== "apercu").map((x) => x.statut).sort(),
    ["en_cours", "en_file", "en_file", "terminee"],
  );
});

test("P5-C3 : une 4e étape en file est refusée avec la limite de 3", async () => {
  const j = await coureurAvecFile();
  const r = await enFile(j, EVREUX, T0);
  assert.equal(r.statut, 409, JSON.stringify(r.corps));
  assert.equal(r.corps.code, "file");
  assert.match(r.corps.message, /3 étapes au maximum/);
  const e = (await j.appel("GET", "/etat", undefined, iso(T0))).corps;
  assert.equal(e.file.length, 3);
});
