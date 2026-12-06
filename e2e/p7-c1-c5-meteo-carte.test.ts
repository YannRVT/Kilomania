// P7-C1 : un joueur regarde la Carte, il voit la météo actuelle à la position du coureur (vent et direction, pluie, température).
// P7-C5 : deux joueurs dans la même zone à la même heure voient la même météo.
import assert from "node:assert/strict";
import { test } from "node:test";
import { inscription, iso, nouveauCompte, pseudoUnique, T0 } from "./aides.ts";

async function joueurAuPointZero() {
  const j = await nouveauCompte();
  const r = await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(T0));
  if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
  return j;
}

test("P7-C1 : l'état du coureur porte la météo actuelle à sa position : vent, direction, pluie, température", async () => {
  const j = await joueurAuPointZero();
  const { statut, corps } = await j.appel("GET", "/etat", undefined, iso(T0));
  assert.equal(statut, 200);
  const m = corps.coureur.meteo;
  assert.equal(typeof m.ventKmh, "number");
  assert.ok(m.ventKmh >= 0 && m.ventKmh < 120, JSON.stringify(m));
  assert.ok(m.ventVersDeg >= 0 && m.ventVersDeg < 360, JSON.stringify(m));
  assert.equal(typeof m.pluie, "boolean");
  assert.equal(typeof m.neige, "boolean");
  assert.ok(m.temperatureC > -30 && m.temperatureC < 45, JSON.stringify(m));
  // La météo change avec l'heure : sur une journée, le vent ou la température varient.
  const soir = (await j.appel("GET", "/etat", undefined, iso(T0 + 10 * 3_600_000))).corps.coureur.meteo;
  assert.notDeepEqual(soir, m);
});

test("P7-C5 : deux joueurs au même endroit, à la même heure, voient la même météo", async () => {
  const [a, b] = await Promise.all([joueurAuPointZero(), joueurAuPointZero()]);
  for (const h of [0, 3, 7]) {
    const t = iso(T0 + h * 3_600_000);
    const [ma, mb] = await Promise.all([a, b].map(async (j) => (await j.appel("GET", "/etat", undefined, t)).corps.coureur.meteo));
    assert.deepEqual(ma, mb, `à ${t}`);
  }
});
