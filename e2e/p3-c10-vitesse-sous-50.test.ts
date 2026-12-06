// P3-C10 : un joueur passe sous 50 % d'énergie, il voit la vitesse de son coureur baisser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { action, coureurEnRoute, jusqua, T0 } from "./aides.ts";

test("P3-C10 : sous 50 % d'énergie le coureur ralentit ; un gel qui le repasse au-dessus lui rend sa vitesse", async () => {
  const j = await coureurEnRoute();
  const { t, etat } = await jusqua(j, T0, (e) => e.coureur.energie < 50 && e.coureur.pignons >= 200, 5);
  await action(j, { type: "acheterRavito", aliment: "gel" }, t);
  const r = (await action(j, { type: "manger", aliment: "gel" }, t)).corps;
  assert.ok(r.coureur.energie >= 50);
  // Même instant, même endroit : seul le niveau d'énergie change (palier 0,92 sous 50 %).
  const ratio = r.coureur.vitesseKmh / etat.coureur.vitesseKmh;
  assert.ok(ratio > 1.04 && ratio < 1.15, `${etat.coureur.vitesseKmh} → ${r.coureur.vitesseKmh} km/h`);
});
