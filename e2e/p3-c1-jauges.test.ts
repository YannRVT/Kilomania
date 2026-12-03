// P3-C1 : un joueur regarde la Carte, il voit les jauges d'énergie et d'estomac de son coureur.
import assert from "node:assert/strict";
import { test } from "node:test";
import { coureurEnRoute, iso, T0 } from "./aides.ts";

test("P3-C1 : l'état donne l'énergie, l'estomac, la musette et leur évolution dans la chronologie", async () => {
  const j = await coureurEnRoute();
  const e = (await j.appel("GET", "/etat", undefined, iso(T0 + 60 * 60_000))).corps;
  assert.ok(e.coureur.energie > 70 && e.coureur.energie < 100, `énergie ${e.coureur.energie}`);
  assert.equal(e.coureur.estomac, 0);
  assert.deepEqual(e.coureur.musette, { gel: 0, barre: 0 });
  assert.equal(e.ravito.estomacCapacite, 50);
  assert.equal(e.ravito.digestionParH, 5);
  assert.deepEqual(e.ravito.gel, { prix: 200, energie: 25, estomac: 25 });
  // L'énergie baisse au fil de la chronologie : l'app anime la jauge sans formule.
  const ch = e.chronologie;
  assert.ok(ch.length > 10 && ch.at(-1).energie < ch[0].energie);
  assert.ok(ch.every((p: any) => p.energie >= 0 && p.energie <= 100 && p.estomac >= 0 && p.estomac <= 50));
});
