// P2-C6 : un joueur ferme l'app 1 h puis la rouvre, il voit son coureur plus loin, à la position prévue par la
// chronologie, et la trace parcourue.
import assert from "node:assert/strict";
import { test } from "node:test";
import { positionSurTrace } from "../serveur/jeu.ts";
import { distanceAuTrace, iso, joueurAvecApercu, T0 } from "./aides.ts";

test("P2-C6 : 1 h plus tard, le coureur est là où la chronologie l'avait prévu", async () => {
  const { j, apercu } = await joueurAvecApercu("28085"); // Chartres : l'étape dure plus d'une heure
  assert.equal(apercu.statut, 200, JSON.stringify(apercu.corps));
  const v = (await j.appel("POST", `/etapes/${apercu.corps.id}/valider`, undefined, iso(T0))).corps;
  const prevu = v.chronologie.find((p: { t: string }) => Date.parse(p.t) === T0 + 60 * 60_000);
  assert.ok(prevu, "la chronologie couvre l'heure qui suit");

  const r = (await j.appel("GET", "/etat", undefined, iso(T0 + 60 * 60_000))).corps;
  assert.ok(r.etape.parcouruM > v.etape.parcouruM + 10_000, "plus loin qu'au départ");
  assert.ok(Math.abs(r.etape.parcouruM - prevu.parcouruM) < 1, `${r.etape.parcouruM} m contre ${prevu.parcouruM} m prévus`);
  // Position = point du tracé à la distance parcourue : la trace parcourue s'en déduit.
  const [lon, lat] = positionSurTrace(r.etape.points, r.etape.parcouruM);
  assert.ok(Math.abs(r.coureur.position.lon - lon) < 1e-6 && Math.abs(r.coureur.position.lat - lat) < 1e-6);
  assert.ok(distanceAuTrace(r.coureur.position, r.etape.points) < 1);
  // Le compteur total suit (distance annoncée = distance parcourue).
  assert.equal(r.coureur.distanceTotaleM, Math.round(r.etape.parcouruM) === r.etape.parcouruM ? r.etape.parcouruM : r.coureur.distanceTotaleM);
  assert.ok(Math.abs(r.coureur.distanceTotaleM - r.etape.parcouruM) < 1);
});
