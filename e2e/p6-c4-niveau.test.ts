// P6-C4 : un coureur dépasse le seuil d'XP d'un niveau, le joueur voit le nouveau niveau et la vitesse sur le plat augmentée.
import assert from "node:assert/strict";
import { test } from "node:test";
import { coureurEnRoute, iso, jusqua, T0 } from "./aides.ts";

test("P6-C4 : passé le seuil d'XP, niveau 2 et vitesse sur le plat plus élevée", async () => {
  const j = await coureurEnRoute();
  const depart = (await j.appel("GET", "/etat", undefined, iso(T0))).corps;
  assert.equal(depart.coureur.niveau, 1);
  assert.equal(depart.progression.niveau, 1);
  assert.ok(depart.progression.xp < depart.progression.xpNiveauSuivant);
  const { etat } = await jusqua(j, T0, (e) => e.progression.niveau === 2);
  assert.equal(etat.coureur.niveau, 2);
  assert.ok(etat.progression.xp >= depart.progression.xpNiveauSuivant, JSON.stringify(etat.progression));
  assert.equal(etat.progression.xpNiveau, depart.progression.xpNiveauSuivant);
  assert.ok(etat.progression.vitessePlatKmh > depart.progression.vitessePlatKmh, JSON.stringify([depart.progression, etat.progression]));
});
