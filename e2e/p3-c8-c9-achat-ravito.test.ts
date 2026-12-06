// P3-C8 : un joueur achète un gel dans l'écran Ravito, il voit son stock augmenter de 1 et ses pignons baisser de 200.
// P3-C9 : un joueur sans pignons suffisants tente un achat de ravito, il voit combien il lui en manque.
import assert from "node:assert/strict";
import { test } from "node:test";
import { action, coureurEnRoute, inscription, iso, jusqua, nouveauCompte, pseudoUnique, T0 } from "./aides.ts";

test("P3-C8 : acheter un gel ajoute 1 à la musette et retire 200 pignons", async () => {
  const j = await coureurEnRoute();
  const { t, etat } = await jusqua(j, T0, (e) => e.coureur.pignons >= 200);
  const r = await action(j, { type: "acheterRavito", aliment: "gel", quantite: 1 }, t);
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.coureur.musette.gel, etat.coureur.musette.gel + 1);
  assert.equal(r.corps.coureur.pignons, etat.coureur.pignons - 200);
  // Relu plus tard : l'achat est bien enregistré.
  const relu = (await j.appel("GET", "/etat", undefined, iso(t))).corps;
  assert.equal(relu.coureur.musette.gel, 1);
});

test("P3-C9 : sans assez de pignons, l'achat est refusé avec le montant manquant", async () => {
  const j = await nouveauCompte();
  await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique() }), iso(T0));
  const r = await action(j, { type: "acheterRavito", aliment: "gel", quantite: 2 }, T0);
  assert.equal(r.statut, 402);
  assert.equal(r.corps.code, "pignons");
  assert.equal(r.corps.manque, 400);
  assert.match(r.corps.message, /Il manque 400 pignons/);
  const e = (await j.appel("GET", "/etat", undefined, iso(T0))).corps;
  assert.deepEqual(e.coureur.musette, { gel: 0, barre: 0 });
  assert.equal(e.coureur.pignons, 0);
});

test("P3-C8/C9 : quantité ou aliment invalides refusés sans rien débiter", async () => {
  const j = await nouveauCompte();
  await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique() }), iso(T0));
  for (const corps of [
    { type: "acheterRavito", aliment: "gel", quantite: -1 },
    { type: "acheterRavito", aliment: "gel", quantite: 1.5 },
    { type: "acheterRavito", aliment: "pizza" },
    { type: "voler", aliment: "gel" },
  ]) {
    const r = await action(j, corps, T0);
    assert.equal(r.statut, 400, JSON.stringify(corps));
  }
  // Manger sans rien dans la musette : refus, rien ne change.
  const m = await action(j, { type: "manger", aliment: "gel" }, T0);
  assert.equal(m.corps.code, "stock");
});
