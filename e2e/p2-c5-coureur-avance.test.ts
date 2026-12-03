// P2-C5 : un joueur valide une étape, il voit son coureur avancer sur la carte le long de vraies routes,
// avec sa vitesse et l'heure d'arrivée prévue.
import assert from "node:assert/strict";
import { test } from "node:test";
import { distanceAuTrace, distanceM, iso, joueurAvecApercu, POINT_ZERO, T0 } from "./aides.ts";

test("P2-C5 : après validation, le coureur avance sur le tracé routier avec vitesse et arrivée prévue", async () => {
  const { j, apercu } = await joueurAvecApercu("78646"); // Versailles
  assert.equal(apercu.statut, 200, JSON.stringify(apercu.corps));
  const v = await j.appel("POST", `/etapes/${apercu.corps.id}/valider`, undefined, iso(T0));
  assert.equal(v.statut, 200, JSON.stringify(v.corps));
  const etape = v.corps.etape;
  assert.equal(etape.id, apercu.corps.id);
  assert.equal(etape.distanceM, apercu.corps.distanceM);
  assert.ok(etape.arriveePrevue, "heure d'arrivée prévue");
  assert.ok(v.corps.chronologie.length > 10, "chronologie pour animer le trajet");

  // Vraies routes : le tracé suit le réseau (plus long que le vol d'oiseau, nombreux points).
  const volOiseau = distanceM(POINT_ZERO, { lon: etape.arrivee.lon, lat: etape.arrivee.lat });
  assert.ok(etape.distanceM > volOiseau * 1.05, `${etape.distanceM} m pour ${Math.round(volOiseau)} m à vol d'oiseau`);

  const t30 = await j.appel("GET", "/etat", undefined, iso(T0 + 30 * 60_000));
  const c = t30.corps;
  assert.ok(c.etape.parcouruM > 3_000, `parcouru ${c.etape.parcouruM} m en 30 min`);
  assert.ok(c.coureur.vitesseKmh > 10 && c.coureur.vitesseKmh <= 55, `vitesse ${c.coureur.vitesseKmh}`);
  assert.equal(c.coureur.statut, "roule");
  assert.ok(distanceAuTrace(c.coureur.position, etape.points) < 1, "le coureur est sur le tracé");
  assert.equal(c.etape.arriveePrevue, etape.arriveePrevue);
});
