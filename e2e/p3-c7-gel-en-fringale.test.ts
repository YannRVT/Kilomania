// P3-C7 : un joueur donne un gel pendant une fringale, il voit le coureur repartir immédiatement.
import assert from "node:assert/strict";
import { test } from "node:test";
import { action, coureurEnRoute, iso, jusqua, T0 } from "./aides.ts";

test("P3-C7 : un gel en pleine fringale fait repartir le coureur tout de suite", async () => {
  const j = await coureurEnRoute();
  const { t } = await jusqua(j, T0, (e) => e.coureur.statut === "fringale");
  assert.equal((await action(j, { type: "acheterRavito", aliment: "gel" }, t)).statut, 200);
  const r = await action(j, { type: "manger", aliment: "gel" }, t);
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.coureur.statut, "roule");
  assert.ok(r.corps.coureur.vitesseKmh > 5);
  const apres = (await j.appel("GET", "/etat", undefined, iso(t + 15 * 60_000))).corps;
  assert.equal(apres.coureur.statut, "roule");
  assert.ok(apres.etape.parcouruM > r.corps.etape.parcouruM + 1_000);
});
