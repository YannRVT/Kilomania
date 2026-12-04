// P6-C7 : un coureur niveau 50 gagne de l'XP, le joueur voit le niveau rester à 50.
import assert from "node:assert/strict";
import { test } from "node:test";
import { iso, joueurAvecApercu, modifierEtat, T0, VERSAILLES } from "./aides.ts";

test("P6-C7 : au niveau 50, l'XP continue de monter mais le niveau reste à 50", async () => {
  const { j, apercu } = await joueurAvecApercu(VERSAILLES);
  await modifierEtat(j.id, (e) => ({ ...e, niveau: 50, xp: 10_000_000 }));
  const depart = (await j.appel("GET", "/profil", undefined, iso(T0))).corps.progression;
  assert.equal(depart.niveau, 50);
  assert.equal(depart.niveauMax, 50);
  assert.equal(depart.xpNiveauSuivant, null);

  const v = await j.appel("POST", `/etapes/${apercu.corps.id}/valider`, undefined, iso(T0));
  assert.equal(v.statut, 200, JSON.stringify(v.corps));
  const fin = Date.parse(v.corps.etape.arriveePrevue) + 5 * 60_000;
  const arrivee = (await j.appel("GET", "/profil", undefined, iso(fin))).corps.progression;
  assert.ok(arrivee.xp > depart.xp, JSON.stringify([depart, arrivee]));
  assert.equal(arrivee.niveau, 50);
  assert.equal(arrivee.vitessePlatKmh, depart.vitessePlatKmh);
});
