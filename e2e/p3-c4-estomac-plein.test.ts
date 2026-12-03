// P3-C4 : un joueur tente de manger avec l'estomac trop plein, il voit un refus avec le temps d'attente.
import assert from "node:assert/strict";
import { test } from "node:test";
import { action, coureurEnRoute, iso, jusqua, T0 } from "./aides.ts";

test("P3-C4 : estomac plein → refus avec l'attente ; l'aliment refusé reste dans la musette", async () => {
  const j = await coureurEnRoute();
  const { t } = await jusqua(j, T0, (e) => e.coureur.pignons >= 520);
  assert.equal((await action(j, { type: "acheterRavito", aliment: "gel", quantite: 2 }, t)).statut, 200);
  assert.equal((await action(j, { type: "acheterRavito", aliment: "barre" }, t)).statut, 200);
  await action(j, { type: "manger", aliment: "gel" }, t);
  const plein = (await action(j, { type: "manger", aliment: "gel" }, t)).corps;
  assert.equal(plein.coureur.estomac, 50);

  const r = await action(j, { type: "manger", aliment: "barre" }, t);
  assert.equal(r.statut, 409);
  assert.equal(r.corps.code, "estomac");
  assert.equal(r.corps.attenteMin, 180, "15 points à digérer à 5 par heure");
  assert.match(r.corps.message, /180 min/);
  const apres = (await j.appel("GET", "/etat", undefined, iso(t))).corps;
  assert.deepEqual(apres.coureur.musette, { gel: 0, barre: 1 });

  // Passé l'attente annoncée, la barre passe.
  const ok = await action(j, { type: "manger", aliment: "barre" }, t + 180 * 60_000);
  assert.equal(ok.statut, 200, JSON.stringify(ok.corps));
});
