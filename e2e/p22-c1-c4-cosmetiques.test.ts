// P22-C1 … C4 : cosmétiques. Aperçu avant l'achat, maillot acheté et porté sur la carte, vu par un ami,
// sans aucun effet sur la vitesse ni la consommation.
import assert from "node:assert/strict";
import { test } from "node:test";
import p from "../config/parametres.json" with { type: "json" };
import type { VueCosmetiques } from "../serveur/cosmetiques.ts";
import type { VueConnus } from "../serveur/jeu.ts";
import { action, coureurEnRoute, CYCLISTE, inscription, iso, modifierEtat, nouveauCompte, pseudoUnique, T0, type Joueur } from "./aides.ts";

const H = 3_600_000;
const POIS = p.cosmetiques.find((x) => x.id === "maillot-pois")!;
const ROUGE = p.inscription.maillots.find((m) => m.id === "rouge")!.couleur;

const cosmetiques = async (j: Joueur, t: number) => {
  const r = await j.appel("GET", "/cosmetiques", undefined, iso(t));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  return r.corps as VueCosmetiques;
};
const crediter = (j: Joueur, pignons: number) => modifierEtat(j.id, (e) => ({ ...e, pignons }));

test("P22-C1, C2 : aperçu du maillot avant l'achat, puis maillot acheté, porté et sur la carte", async () => {
  const j = await coureurEnRoute();
  await crediter(j, 3000);
  const avant = await cosmetiques(j, T0);
  assert.equal(avant.apparence.couleur, ROUGE);
  const pois = avant.cosmetiques.find((x) => x.id === POIS.id)!;
  // C1 : l'aperçu montre le cycliste avec ce maillot, le reste inchangé, sans rien acheter.
  assert.deepEqual(pois.apercu, { ...avant.apparence, couleur: POIS.couleur });
  assert.equal(pois.possede, false);
  assert.equal(pois.prix, POIS.prix);
  assert.equal((await cosmetiques(j, T0)).pignons, 3000);
  // Porter sans avoir acheté : refusé.
  assert.equal((await j.appel("POST", "/cosmetiques/porter", { id: POIS.id }, iso(T0))).statut, 409);

  // C2 : achat (débité au journal), puis port ; la carte (GET /etat) montre le maillot.
  const achat = await action(j, { type: "acheterCosmetique", id: POIS.id }, T0);
  assert.equal(achat.statut, 200, JSON.stringify(achat.corps));
  assert.equal(achat.corps.coureur.pignons, 3000 - POIS.prix);
  assert.equal((await action(j, { type: "acheterCosmetique", id: POIS.id }, T0)).statut, 409, "pas deux fois");
  const porte = await j.appel("POST", "/cosmetiques/porter", { id: POIS.id }, iso(T0));
  assert.equal(porte.statut, 200, JSON.stringify(porte.corps));
  assert.equal((porte.corps as VueCosmetiques).cosmetiques.find((x) => x.id === POIS.id)?.porte, true);
  assert.equal((await j.appel("GET", "/etat", undefined, iso(T0))).corps.joueur.apparence.couleur, POIS.couleur);
  const profil = (await j.appel("GET", "/profil", undefined, iso(T0))).corps;
  assert.equal(profil.maillot, POIS.id);

  // Casque et couleur de trace : portés, ils apparaissent dans l'apparence.
  await crediter(j, 10_000);
  for (const id of ["casque-or", "trace-turquoise"]) {
    assert.equal((await action(j, { type: "acheterCosmetique", id }, T0)).statut, 200);
    assert.equal((await j.appel("POST", "/cosmetiques/porter", { id }, iso(T0))).statut, 200);
  }
  const app = (await j.appel("GET", "/etat", undefined, iso(T0))).corps.joueur.apparence;
  assert.deepEqual([app.couleur, app.casque, app.trace], [POIS.couleur, "#d4a72c", "#1b998b"]);
});

test("P22-C3 : un ami voit le joueur avec son nouveau maillot sur la carte", async () => {
  const nouveau = async () => {
    const j = await nouveauCompte();
    const pseudo = pseudoUnique();
    const r = await j.appel("POST", "/joueur", inscription({ pseudo, cycliste: { ...CYCLISTE, maillot: "rouge" } }), iso(T0));
    assert.equal(r.statut, 200, JSON.stringify(r.corps));
    return { j, pseudo };
  };
  const [a, b] = await Promise.all([nouveau(), nouveau()]);
  const code = (await b.j.appel("GET", "/amis", undefined, iso(T0))).corps.code;
  assert.equal((await a.j.appel("POST", "/amis", { code }, iso(T0))).statut, 200);
  await crediter(b.j, POIS.prix);
  assert.equal((await action(b.j, { type: "acheterCosmetique", id: POIS.id }, T0)).statut, 200);
  assert.equal((await b.j.appel("POST", "/cosmetiques/porter", { id: POIS.id }, iso(T0))).statut, 200);

  const r = await a.j.appel<VueConnus>("GET", "/connus", undefined, iso(T0 + H));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.connus.find((c) => c.pseudo === b.pseudo)?.couleur, POIS.couleur);
});

test("P22-C4 et invariant : équiper des cosmétiques ne change ni la vitesse ni la consommation", async () => {
  const j = await coureurEnRoute();
  const t = T0 + H;
  await crediter(j, 100_000);
  const etat = async () => (await j.appel("GET", "/etat", undefined, iso(t))).corps;
  const garage = async () => (await j.appel("GET", "/garage", undefined, iso(t))).corps.bonus;
  const avant = { etat: await etat(), garage: await garage() };
  for (const c of p.cosmetiques) {
    assert.equal((await action(j, { type: "acheterCosmetique", id: c.id }, t)).statut, 200, c.id);
    assert.equal((await j.appel("POST", "/cosmetiques/porter", { id: c.id }, iso(t))).statut, 200, c.id);
  }
  const apres = { etat: await etat(), garage: await garage() };
  assert.equal(apres.etat.coureur.vitesseKmh, avant.etat.coureur.vitesseKmh);
  assert.equal(apres.etat.coureur.energie, avant.etat.coureur.energie);
  // Arrivée prévue : simulation de toute l'étape (vitesse, consommation, fringales, nuit).
  assert.equal(apres.etat.etape.arriveePrevue, avant.etat.etape.arriveePrevue);
  assert.deepEqual(apres.garage, avant.garage);
});
