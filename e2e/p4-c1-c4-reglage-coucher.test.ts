// P4-C1 : un nouveau joueur ouvre l'écran Nuit, il voit le coucher réglé à 23 h et le réveil à 7 h.
// P4-C2 : un joueur choisit un coucher à 21 h, il voit le réveil prévu à 5 h et « appliqué à partir de la nuit suivante ».
// P4-C3 : un coucher hors de la plage 20 h – 2 h ne peut pas être choisi.
// P4-C4 : un deuxième changement le même jour est refusé avec le moment où il pourra le refaire.
import assert from "node:assert/strict";
import { test } from "node:test";
import { action, heureParis, inscription, iso, nouveauCompte, pseudoUnique } from "./aides.ts";

async function nouveauJoueur(t: number) {
  const j = await nouveauCompte();
  const r = await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(t));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  return { j, vue: r.corps };
}

test("P4-C1 : coucher à 23 h et réveil à 7 h par défaut", async () => {
  const { vue } = await nouveauJoueur(heureParis(9));
  assert.equal(vue.nuit.coucherMin, 23 * 60);
  assert.equal(vue.nuit.reveilMin, 7 * 60);
  assert.equal(vue.nuit.coucherEnAttenteMin, null);
  assert.equal(vue.nuit.prochainReglageDansMin, 0);
  assert.deepEqual(vue.nuit.plage, { debutMin: 20 * 60, finMin: 2 * 60, pasMin: 30 });
});

test("P4-C2 : un coucher à 21 h donne un réveil à 5 h, appliqué à partir de la nuit suivante", async () => {
  const { j } = await nouveauJoueur(heureParis(9));
  const r = await action(j, { type: "reglerCoucher", minutes: 21 * 60 }, heureParis(9, 5));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.nuit.coucherEnAttenteMin, 21 * 60);
  assert.equal(r.corps.nuit.reveilEnAttenteMin, 5 * 60);
  assert.equal(r.corps.nuit.coucherMin, 23 * 60, "la nuit qui vient garde l'ancien réglage");
  // La nuit de ce soir commence toujours à 23 h, la suivante à 21 h.
  const a22 = (await j.appel("GET", "/etat", undefined, iso(heureParis(22)))).corps;
  assert.notEqual(a22.coureur.statut, "nuit");
  assert.equal((await j.appel("GET", "/etat", undefined, iso(heureParis(23, 1)))).corps.coureur.statut, "nuit");
  const lendemain = (await j.appel("GET", "/etat", undefined, iso(heureParis(21, 1, 1)))).corps;
  assert.equal(lendemain.coureur.statut, "nuit");
  assert.equal(lendemain.nuit.coucherMin, 21 * 60);
});

test("P4-C3 : un coucher hors de 20 h – 2 h est refusé", async () => {
  const { j } = await nouveauJoueur(heureParis(9));
  for (const minutes of [19 * 60 + 30, 2 * 60 + 30, 12 * 60, -60, 24 * 60, 22.5]) {
    const r = await action(j, { type: "reglerCoucher", minutes }, heureParis(9, 5));
    assert.equal(r.statut, 409, `${minutes} → ${JSON.stringify(r.corps)}`);
    assert.equal(r.corps.code, "coucher");
  }
  // Les bornes sont acceptées.
  assert.equal((await action(j, { type: "reglerCoucher", minutes: 2 * 60 }, heureParis(9, 6))).statut, 200);
});

test("P4-C4 : un deuxième changement le même jour est refusé avec l'heure où il redevient possible", async () => {
  const { j } = await nouveauJoueur(heureParis(9));
  assert.equal((await action(j, { type: "reglerCoucher", minutes: 21 * 60 }, heureParis(9, 30))).statut, 200);
  const r = await action(j, { type: "reglerCoucher", minutes: 22 * 60 }, heureParis(10));
  assert.equal(r.statut, 409);
  assert.equal(r.corps.code, "coucher_du_jour");
  assert.equal(r.corps.attenteMin, 14 * 60, "jusqu'à minuit, heure de Paris");
  assert.match(r.corps.message, /14 h 00, à minuit/);
  const e = (await j.appel("GET", "/etat", undefined, iso(heureParis(10)))).corps;
  assert.equal(e.nuit.prochainReglageDansMin, 14 * 60);
  assert.equal(e.nuit.coucherEnAttenteMin, 21 * 60, "le premier réglage reste");
  // Après minuit, c'est de nouveau possible.
  assert.equal((await action(j, { type: "reglerCoucher", minutes: 22 * 60 }, heureParis(0, 1, 1))).statut, 200);
});
