// P5-C4 : un joueur change l'étape en cours, le coureur suit le nouvel itinéraire depuis sa position, sans perte de pignons.
// P5-C5 : un nouveau changement moins de 10 min après le précédent montre le temps restant.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CHARTRES, coureurEnRoute, distanceAuTrace, distanceM, iso, T0, VERSAILLES } from "./aides.ts";

const MIN = 60_000;

test("P5-C4 : changer d'étape en roulant : même position, mêmes pignons, nouveau tracé depuis le coureur", async () => {
  const j = await coureurEnRoute(); // vers Reims
  const t1 = T0 + 40 * MIN;
  const a = await j.appel("POST", "/etapes/apercu", { ville: CHARTRES }, iso(t1));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  // Le joueur lit l'aperçu 5 min : le coureur a continué sur l'ancienne route.
  const t2 = t1 + 5 * MIN;
  const avant = (await j.appel("GET", "/etat", undefined, iso(t2))).corps;
  const v = await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(t2));
  assert.equal(v.statut, 200, JSON.stringify(v.corps));
  const apres = v.corps;
  assert.match(apres.etape.arrivee.nom, /Chartres/);
  assert.ok(distanceM(apres.coureur.position, avant.coureur.position) < 1, "même position");
  assert.equal(apres.coureur.pignons, avant.coureur.pignons, "aucun pignon perdu");
  assert.equal(apres.coureur.distanceTotaleM, avant.coureur.distanceTotaleM);
  assert.equal(apres.etape.parcouruM, 0);
  assert.ok(distanceM(apres.coureur.position, { lon: apres.etape.points[0][0], lat: apres.etape.points[0][1] }) < 1, "le tracé part du coureur");
  assert.equal(apres.etape.points.at(-1)[3], apres.etape.distanceM);

  const plusTard = (await j.appel("GET", "/etat", undefined, iso(t2 + 30 * MIN))).corps;
  assert.ok(plusTard.etape.parcouruM > 5_000);
  assert.ok(distanceAuTrace(plusTard.coureur.position, plusTard.etape.points) < 1, "sur le nouveau tracé");
  assert.ok(Math.abs(plusTard.coureur.distanceTotaleM - (avant.coureur.distanceTotaleM + plusTard.etape.parcouruM)) < 1);
});

test("P5-C4 : un aperçu trop ancien (coureur au-delà de la bifurcation) est refusé", async () => {
  const j = await coureurEnRoute();
  const a = await j.appel("POST", "/etapes/apercu", { ville: CHARTRES }, iso(T0 + 40 * MIN));
  const v = await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(T0 + 60 * MIN));
  assert.equal(v.statut, 409);
  assert.equal(v.corps.code, "apercu_perime");
});

test("P5-C5 : deux changements à moins de 10 min : refus avec le temps restant", async () => {
  const j = await coureurEnRoute();
  const t1 = T0 + 40 * MIN;
  const a = await j.appel("POST", "/etapes/apercu", { ville: CHARTRES }, iso(t1));
  assert.equal((await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(t1))).statut, 200);
  const t2 = t1 + 4 * MIN;
  const e = (await j.appel("GET", "/etat", undefined, iso(t2))).corps;
  assert.equal(e.itineraire.prochainChangementDansMin, 6);
  const b = await j.appel("POST", "/etapes/apercu", { ville: VERSAILLES }, iso(t2));
  assert.equal(b.statut, 200, "l'aperçu reste possible");
  const r = await j.appel("POST", `/etapes/${b.corps.id}/valider`, undefined, iso(t2));
  assert.equal(r.statut, 409);
  assert.equal(r.corps.code, "changement");
  assert.equal(r.corps.attenteMin, 6);
  assert.match(r.corps.message, /dans 6 min/);
});
