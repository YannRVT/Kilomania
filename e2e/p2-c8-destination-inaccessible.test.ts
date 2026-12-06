// P2-C8 : un joueur choisit une destination inaccessible à vélo, il voit un message d'erreur et aucune étape
// n'est créée.
import assert from "node:assert/strict";
import { test } from "node:test";
import { demarrerServeur, etapesEnBase, inscription, nouveauCompte, pseudoUnique, routeurSansChemin } from "./aides.ts";

test("P2-C8 : sans chemin cyclable jusqu'à la destination, message d'erreur et aucune étape", async () => {
  // Dans le rayon de 150 km autour de Paris, le réseau OSM relie tout point à moins de 500 m :
  // le cas « aucun chemin » est donc rejoué avec un routeur qui répond comme GraphHopper dans ce cas.
  const base = await demarrerServeur(await routeurSansChemin());
  const j = await nouveauCompte(base);
  await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique() }));
  const r = await j.appel("POST", "/etapes/apercu", { lon: 2.0, lat: 49.2 });
  assert.equal(r.statut, 422, JSON.stringify(r.corps));
  assert.equal(r.corps.code, "inaccessible");
  assert.match(r.corps.message, /inaccessible à vélo/);
  assert.deepEqual(await etapesEnBase(j.id), []);
});

test("P2-C8 : une destination hors du rayon de 5 à 150 km est refusée avec la règle, sans étape", async () => {
  const j = await nouveauCompte();
  await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique() }));
  for (const dest of [
    { lon: 2.35, lat: 48.86 }, // à 1 km
    { lon: 4.83, lat: 45.76 }, // Lyon
    { lon: -3.0, lat: 47.0 }, // Atlantique
  ]) {
    const r = await j.appel("POST", "/etapes/apercu", dest);
    assert.equal(r.statut, 422, `${JSON.stringify(dest)} → ${JSON.stringify(r.corps)}`);
    assert.equal(r.corps.code, "hors_rayon");
    assert.match(r.corps.message, /de 5 à 150 km/);
  }
  assert.deepEqual(await etapesEnBase(j.id), []);
});
