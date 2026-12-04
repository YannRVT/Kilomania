// P7-C2 : un joueur consulte une étape, il voit la prévision heure par heure sur les 6 prochaines heures le long de l'itinéraire.
// P7-C6 : la prévision à 6 h et la météo constatée 6 h plus tard sont les mêmes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { iso, joueurAvecApercu, REIMS, T0 } from "./aides.ts";

const H = 3_600_000;
const scenario = joueurAvecApercu(REIMS);

test("P7-C2 : l'aperçu d'une étape donne la météo heure par heure sur 6 h, le long de l'itinéraire", async () => {
  const { apercu } = await scenario;
  assert.equal(apercu.statut, 200, JSON.stringify(apercu.corps));
  for (const v of apercu.corps.variantes) {
    assert.deepEqual(
      v.prevision.map((h: { t: string }) => h.t),
      [1, 2, 3, 4, 5, 6].map((k) => iso(T0 + k * H)),
    );
    let avant = 0;
    for (const h of v.prevision) {
      assert.ok(h.parcouruM > avant && h.parcouruM <= v.distanceM, `le coureur avance sur l'itinéraire : ${JSON.stringify(h)}`);
      avant = h.parcouruM;
      for (const champ of ["ventKmh", "ventVersDeg", "temperatureC"]) assert.equal(typeof h.meteo[champ], "number");
      assert.equal(typeof h.meteo.pluie, "boolean");
    }
  }
});

test("P7-C6 : 6 h après la validation, la météo constatée est celle prévue à 6 h", async () => {
  const { j, apercu } = await scenario;
  const prevue = apercu.corps.variantes[0].prevision;
  const v = await j.appel("POST", `/etapes/${apercu.corps.variantes[0].id}/valider`, undefined, iso(T0));
  assert.equal(v.statut, 200, JSON.stringify(v.corps));
  for (const k of [1, 3, 6]) {
    const e = (await j.appel("GET", "/etat", undefined, iso(T0 + k * H))).corps;
    const p = prevue[k - 1];
    assert.deepEqual(e.coureur.meteo, p.meteo, `à H+${k}`);
    assert.equal(e.coureur.statut, p.statut, `à H+${k}`);
    assert.ok(Math.abs(e.etape.parcouruM - p.parcouruM) < 1, `à H+${k} : ${e.etape.parcouruM} au lieu de ${p.parcouruM}`);
  }
});
