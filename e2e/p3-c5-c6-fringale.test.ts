// P3-C5 : un coureur atteint 0 % d'énergie, le joueur voit le statut « fringale » et le coureur arrêté.
// P3-C6 : un coureur en fringale atteint 30 % sans intervention, le joueur voit le coureur repartir seul.
import assert from "node:assert/strict";
import { test } from "node:test";
import { coureurEnRoute, distanceM, iso, jusqua, T0 } from "./aides.ts";

test("P3-C5 et P3-C6 : à 0 % le coureur s'arrête en fringale, puis repart seul à 30 %", async () => {
  const j = await coureurEnRoute();
  const { t, etat } = await jusqua(j, T0, (e) => e.coureur.statut === "fringale");
  assert.ok(etat.coureur.energie < 1, `énergie ${etat.coureur.energie}`);
  assert.equal(etat.coureur.vitesseKmh, 0);
  assert.ok(etat.etape, "toujours en route vers Reims");

  const plusTard = (await j.appel("GET", "/etat", undefined, iso(t + 3 * 60 * 60_000))).corps;
  assert.equal(plusTard.coureur.statut, "fringale");
  assert.ok(distanceM(plusTard.coureur.position, etat.coureur.position) < 1, "arrêté sur la carte");
  assert.equal(plusTard.etape.parcouruM, etat.etape.parcouruM);

  // Récupération de 5 %/h depuis 0 : rien avant 5 h 30, puis minute par minute jusqu'à la reprise.
  const avant = (await j.appel("GET", "/etat", undefined, iso(t + 330 * 60_000))).corps;
  assert.equal(avant.coureur.statut, "fringale");
  const reprise = await jusqua(j, t + 331 * 60_000, (e) => e.coureur.statut !== "fringale", 1, 1);
  assert.equal(reprise.etat.coureur.statut, "roule");
  // À la minute de la reprise, il a déjà roulé moins d'une minute : à peine sous 30 %.
  assert.ok(reprise.etat.coureur.energie > 29.5 && reprise.etat.coureur.energie < 30.5, `${reprise.etat.coureur.energie} %`);
  const h = (reprise.t - t) / 3_600_000;
  assert.ok(h >= 5.5 && h <= 6.5, `reprise après ${h} h (30 % à 5 %/h)`);
  const ensuite = (await j.appel("GET", "/etat", undefined, iso(reprise.t + 30 * 60_000))).corps;
  assert.ok(ensuite.etape.parcouruM > reprise.etat.etape.parcouruM + 3_000, "il avance de nouveau");
});
