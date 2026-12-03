// P4-C9 : un joueur met son coureur en pause, il le voit arrêté et l'énergie remonter lentement ;
// il appuie sur « reprendre », le coureur repart.
import assert from "node:assert/strict";
import { test } from "node:test";
import { action, coureurEnRoute, distanceM, heureParis, iso } from "./aides.ts";

test("P4-C9 : pause → arrêté, +5 %/h ; reprendre → il repart", async () => {
  const j = await coureurEnRoute(heureParis(9));
  const t = heureParis(10);
  const p = await action(j, { type: "pause" }, t);
  assert.equal(p.statut, 200, JSON.stringify(p.corps));
  assert.equal(p.corps.coureur.statut, "pause");
  assert.equal(p.corps.coureur.vitesseKmh, 0);
  assert.equal(p.corps.nuit.pause, true);

  const h2 = (await j.appel("GET", "/etat", undefined, iso(t + 2 * 3_600_000))).corps;
  assert.equal(h2.coureur.statut, "pause");
  assert.ok(distanceM(h2.coureur.position, p.corps.coureur.position) < 1, "arrêté");
  assert.equal(h2.etape.parcouruM, p.corps.etape.parcouruM);
  assert.ok(Math.abs(h2.coureur.energie - Math.min(100, p.corps.coureur.energie + 10)) < 0.01, `${p.corps.coureur.energie} → ${h2.coureur.energie} %`);

  const r = await action(j, { type: "reprendre" }, t + 2 * 3_600_000);
  assert.equal(r.corps.coureur.statut, "roule");
  assert.equal(r.corps.nuit.pause, false);
  const apres = (await j.appel("GET", "/etat", undefined, iso(t + 2.5 * 3_600_000))).corps;
  assert.ok(apres.etape.parcouruM > h2.etape.parcouruM + 3_000, "il repart");
});
