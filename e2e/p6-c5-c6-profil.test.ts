// P6-C5 : le Profil montre niveau, XP, km et D+ totaux et la liste des étapes passées.
// P6-C6 : un nouveau joueur a un historique vide (l'app l'invite alors à choisir sa première étape).
import assert from "node:assert/strict";
import { test } from "node:test";
import { inscription, iso, joueurAvecApercu, nouveauCompte, pseudoUnique, T0, VERSAILLES } from "./aides.ts";

test("P6-C5 : après une étape, le Profil montre la progression et l'étape passée", async () => {
  const { j, apercu } = await joueurAvecApercu(VERSAILLES);
  const v = (await j.appel("POST", `/etapes/${apercu.corps.id}/valider`, undefined, iso(T0))).corps;
  const fin = Date.parse(v.etape.arriveePrevue) + 5 * 60_000;
  const r = await j.appel("GET", "/profil", undefined, iso(fin));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  const { progression, etapes } = r.corps;
  assert.equal(progression.niveau, 1);
  assert.ok(progression.xp > 0);
  assert.ok(Math.abs(progression.distanceTotaleM - v.etape.distanceM) <= 1, JSON.stringify([progression, v.etape.distanceM]));
  assert.ok(Math.abs(progression.dplusTotalM - v.etape.dplusM) <= 1, JSON.stringify([progression, v.etape.dplusM]));
  assert.equal(etapes.length, 1);
  assert.match(etapes[0].arrivee, /Versailles/);
  assert.equal(etapes[0].distanceM, Math.round(v.etape.distanceM));
  assert.ok(Date.parse(etapes[0].termineeLe) <= fin);
});

test("P6-C6 : un nouveau joueur a un historique vide", async () => {
  const j = await nouveauCompte();
  await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(T0));
  const r = await j.appel("GET", "/profil", undefined, iso(T0));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.deepEqual(r.corps.etapes, []);
  assert.equal(r.corps.progression.niveau, 1);
  assert.equal(r.corps.progression.xp, 0);
  assert.equal(r.corps.progression.distanceTotaleM, 0);
});
