// P3-C2 : un joueur donne un gel, il voit l'énergie monter de 25 % immédiatement et l'estomac de 25 points.
import assert from "node:assert/strict";
import { test } from "node:test";
import { action, coureurEnRoute, jusqua, T0 } from "./aides.ts";

test("P3-C2 : un gel donne +25 % d'énergie et +25 d'estomac à l'instant même, et sort de la musette", async () => {
  const j = await coureurEnRoute();
  const { t, etat } = await jusqua(j, T0, (e) => e.coureur.pignons >= 200);
  assert.equal((await action(j, { type: "acheterRavito", aliment: "gel" }, t)).statut, 200);
  const r = await action(j, { type: "manger", aliment: "gel" }, t);
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.ok(Math.abs(r.corps.coureur.energie - Math.min(100, etat.coureur.energie + 25)) < 1e-9);
  assert.equal(r.corps.coureur.estomac, etat.coureur.estomac + 25);
  assert.equal(r.corps.coureur.musette.gel, 0);
});
