// P2-C7 : le coureur atteint la ville d'arrivée, le joueur voit le coureur arrêté sur la ville.
import assert from "node:assert/strict";
import { test } from "node:test";
import { distanceM, etapesEnBase, iso, joueurAvecApercu, T0 } from "./aides.ts";

test("P2-C7 : après l'heure d'arrivée, le coureur est arrêté au bout du tracé, sur la ville", async () => {
  const { j, apercu } = await joueurAvecApercu("78646"); // Versailles
  assert.equal(apercu.statut, 200, JSON.stringify(apercu.corps));
  const v = (await j.appel("POST", `/etapes/${apercu.corps.id}/valider`, undefined, iso(T0))).corps;
  const fin = Date.parse(v.etape.arriveePrevue);
  const bout = v.etape.points.at(-1);

  const apres = (await j.appel("GET", "/etat", undefined, iso(fin + 2 * 60 * 60_000))).corps;
  assert.equal(apres.etape, null, "plus d'étape en cours");
  assert.ok(distanceM(apres.coureur.position, { lon: bout[0], lat: bout[1] }) < 1, "arrêté au bout du tracé");
  assert.ok(distanceM(apres.coureur.position, v.etape.arrivee) < 1_500, "sur la ville d'arrivée");
  assert.equal(apres.coureur.vitesseKmh, 0);
  assert.ok(Math.abs(apres.coureur.distanceTotaleM - v.etape.distanceM) < 1, "distance parcourue = distance annoncée");
  assert.deepEqual((await etapesEnBase(j.id)).map((e) => e.statut), ["terminee"]);

  // Toujours arrêté plus tard.
  const lendemain = (await j.appel("GET", "/etat", undefined, iso(fin + 24 * 60 * 60_000))).corps;
  assert.deepEqual(lendemain.coureur.position, apres.coureur.position);
});
