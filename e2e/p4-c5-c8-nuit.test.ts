// P4-C5 : l'heure de coucher arrive, le coureur est au statut « nuit », arrêté.
// P4-C6 : après 8 h de nuit commencée vers 0 %, l'énergie est à 100 % et le bonus de forme affiché.
// P4-C7 : un réveil après 5 h de nuit fait repartir le coureur, sans bonus de forme.
// P4-C8 : un gel pendant la nuit est refusé.
import assert from "node:assert/strict";
import { test } from "node:test";
import { action, coureurEnRoute, distanceM, heureParis, iso, jusqua } from "./aides.ts";

test("P4-C5 et P4-C6 : coucher à 23 h, coureur arrêté ; réveil à 7 h à 100 % avec le bonus de forme", async () => {
  // Départ à 16 h vers Reims : l'énergie s'épuise vers 22 h, la nuit commence presque à vide.
  const j = await coureurEnRoute(heureParis(16));
  const veille = (await j.appel("GET", "/etat", undefined, iso(heureParis(22, 59)))).corps;
  assert.notEqual(veille.coureur.statut, "nuit");
  assert.ok(veille.coureur.energie < 15, `énergie au coucher ${veille.coureur.energie} %`);

  const nuit = (await j.appel("GET", "/etat", undefined, iso(heureParis(23, 1)))).corps;
  assert.equal(nuit.coureur.statut, "nuit");
  assert.equal(nuit.coureur.vitesseKmh, 0);
  assert.equal(nuit.nuit.finNuitPrevue, iso(heureParis(7, 0, 1)));
  const tard = (await j.appel("GET", "/etat", undefined, iso(heureParis(4, 0, 1)))).corps;
  assert.equal(tard.coureur.statut, "nuit");
  assert.ok(distanceM(tard.coureur.position, nuit.coureur.position) < 1, "aucun km pendant la nuit");

  const matin = (await j.appel("GET", "/etat", undefined, iso(heureParis(7, 1, 1)))).corps;
  assert.notEqual(matin.coureur.statut, "nuit");
  assert.ok(matin.coureur.energie > 99, `énergie ${matin.coureur.energie} %`);
  assert.equal(matin.nuit.formeJusqua, iso(heureParis(10, 0, 1)), "bonus de forme 3 h");
});

test("P4-C7 : réveillé après 5 h de nuit, le coureur repart sans bonus de forme", async () => {
  const j = await coureurEnRoute(heureParis(16));
  const r = await action(j, { type: "reveiller" }, heureParis(4, 0, 1));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.notEqual(r.corps.coureur.statut, "nuit");
  assert.equal(r.corps.nuit.formeJusqua, null);
  assert.ok(r.corps.etape, "toujours en route vers Reims");
  const ensuite = (await j.appel("GET", "/etat", undefined, iso(heureParis(4, 30, 1)))).corps;
  assert.equal(ensuite.coureur.statut, "roule");
  assert.ok(ensuite.etape.parcouruM > r.corps.etape.parcouruM + 2_000, "il avance");
  // Réveiller un coureur éveillé : refus.
  assert.equal((await action(j, { type: "reveiller" }, heureParis(5, 0, 1))).corps.code, "eveille");
});

test("P4-C8 : donner un gel pendant la nuit est refusé, le gel reste dans la musette", async () => {
  const j = await coureurEnRoute(heureParis(9));
  const { t } = await jusqua(j, heureParis(9), (e) => e.coureur.pignons >= 200);
  assert.equal((await action(j, { type: "acheterRavito", aliment: "gel" }, t)).statut, 200);
  const r = await action(j, { type: "manger", aliment: "gel" }, heureParis(1, 0, 1));
  assert.equal(r.statut, 409);
  assert.equal(r.corps.code, "nuit");
  const e = (await j.appel("GET", "/etat", undefined, iso(heureParis(1, 0, 1)))).corps;
  assert.equal(e.coureur.musette.gel, 1);
});
