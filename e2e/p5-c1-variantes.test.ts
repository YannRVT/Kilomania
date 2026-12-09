// P5-C1 : une étape qui a deux variantes montre « le plus court » et « le plus montagneux » avec distances et D+.
import assert from "node:assert/strict";
import { test } from "node:test";
import { iso, joueurAvecApercu, RAMBOUILLET, T0, VERSAILLES } from "./aides.ts";

test("P5-C1 : Paris → Rambouillet propose le plus court et le plus montagneux ; on peut valider l'un ou l'autre", async () => {
  const { j, apercu } = await joueurAvecApercu(RAMBOUILLET);
  assert.equal(apercu.statut, 200, JSON.stringify(apercu.corps));
  const [court, montagne] = apercu.corps.variantes;
  assert.equal(apercu.corps.variantes.length, 2);
  assert.equal(court.variante, "le plus court");
  assert.equal(montagne.variante, "le plus montagneux");
  assert.ok(court.distanceM <= montagne.distanceM, `${court.distanceM} / ${montagne.distanceM}`);
  assert.ok(montagne.dplusM >= court.dplusM * 1.15 && montagne.dplusM - court.dplusM >= 50, `D+ ${court.dplusM} / ${montagne.dplusM}`);
  assert.notEqual(court.id, montagne.id);
  for (const v of [court, montagne]) assert.equal(v.points.at(-1)[3], v.distanceM);
  // Le premier niveau reste la variante la plus courte.
  assert.equal(apercu.corps.id, court.id);

  const v = await j.appel("POST", `/etapes/${montagne.id}/valider`, undefined, iso(T0));
  assert.equal(v.statut, 200, JSON.stringify(v.corps));
  assert.equal(v.corps.etape.id, montagne.id);
  assert.equal(v.corps.etape.distanceM, montagne.distanceM);
});

test("P5-C1 : sans variante nettement plus montagneuse, une seule proposition", async () => {
  const { apercu } = await joueurAvecApercu(VERSAILLES);
  assert.equal(apercu.statut, 200);
  assert.deepEqual(apercu.corps.variantes.map((v: { variante: string }) => v.variante), ["le plus court"]);
});
