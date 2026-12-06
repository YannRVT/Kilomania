// P6-C1 : première visite d'une ville +20 pignons ; deuxième visite, aucun gain.
// P6-C2 : premier passage d'un col au plein tarif de sa catégorie ; passages suivants à 25 %.
// P6-C3 : 4e montée d'un même col dans la journée : pas de pignons de D+, mais km et XP comptés.
// Un seul scénario dans le Morvan : 4 allers Arleuf → Château-Chinon (au moins un col) et 3 retours, le même jour.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ARLEUF, CHATEAU_CHINON, etapeComplete, inscription, iso, nouveauCompte, placerCoureurEnVille, pseudoUnique, T0 } from "./aides.ts";

const p = JSON.parse(readFileSync(new URL("../config/parametres.json", import.meta.url), "utf8"));

const scenario = (async () => {
  const j = await nouveauCompte();
  const cree = await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(T0));
  if (cree.statut !== 200) throw new Error(JSON.stringify(cree.corps));
  await placerCoureurEnVille(j.id, ARLEUF);
  const allers = [];
  const retours = [];
  let t = T0;
  for (let i = 0; i < 4; i++) {
    const aller = await etapeComplete(j, CHATEAU_CHINON, t);
    allers.push(aller);
    t = aller.t;
    if (i === 3) break;
    const retour = await etapeComplete(j, ARLEUF, t);
    retours.push(retour);
    t = retour.t;
  }
  return { allers, retours };
})();

type Gain = { motif: string; montant: number; libelle: string | null; t: string };
type Etape = { avant: { maintenant: string }; apres: { gains: Gain[] } };
/** Gains apparus pendant une étape, dans l'ordre du parcours. */
const gainsPendant = (e: Etape) => e.apres.gains.filter((g) => Date.parse(g.t) > Date.parse(e.avant.maintenant)).reverse();

test("P6-C1 : +20 pignons à la première visite d'une ville, rien à la deuxième", async () => {
  const { allers, retours } = await scenario;
  const villes = (e: Etape) => gainsPendant(e).filter((g) => g.motif === "ville");
  assert.deepEqual(villes(allers[0]).map((g) => [g.libelle, g.montant]), [["Château-Chinon (Ville)", p.pignons.nouvelleVille]]);
  assert.deepEqual(villes(retours[0]).map((g) => [g.libelle, g.montant]), [["Arleuf", p.pignons.nouvelleVille]]);
  assert.deepEqual(villes(allers[1]), []);
  assert.deepEqual(villes(retours[1]), []);
});

test("P6-C2 : col au plein tarif de sa catégorie au premier passage, 25 % ensuite", async () => {
  const { allers } = await scenario;
  const cols = allers[0].etape.cols as { nom: string; categorie: string }[];
  assert.ok(cols.length >= 1, "l'aller doit passer au moins un col catégorisé");
  const plein = cols.map((c) => [c.nom, p.pignons.cols[c.categorie]]);
  const reduit = cols.map((c) => [c.nom, Math.round(p.pignons.cols[c.categorie] * p.pignons.colRepassage)]);
  const gainsCols = (e: Etape) => gainsPendant(e).filter((g) => g.motif === "col").map((g) => [g.libelle, g.montant]);
  assert.deepEqual(gainsCols(allers[0]), plein);
  assert.deepEqual(gainsCols(allers[1]), reduit);
  assert.deepEqual(gainsCols(allers[2]), reduit);
});

test("P6-C3 : 4e montée du jour d'un même col, pas de pignons de D+ mais km et XP comptés", async () => {
  const { allers } = await scenario;
  const bilan = (e: (typeof allers)[number]) => ({
    km: e.apres.progression.distanceTotaleM - e.avant.progression.distanceTotaleM,
    xp: e.apres.progression.xp - e.avant.progression.xp,
    pignons: e.apres.coureur.pignons - e.avant.coureur.pignons,
  });
  const troisieme = bilan(allers[2]);
  const quatrieme = bilan(allers[3]);
  // Même route, mêmes km et même XP (D+ compris) à l'arrondi près.
  assert.ok(Math.abs(troisieme.km - quatrieme.km) <= 1, JSON.stringify({ troisieme, quatrieme }));
  assert.ok(Math.abs(troisieme.xp - quatrieme.xp) <= 1, JSON.stringify({ troisieme, quatrieme }));
  assert.ok(quatrieme.xp > 0);
  // Les pignons de km restent (5 par km) ; ceux du D+ des montées disparaissent (au moins 100 m de D+).
  assert.ok(quatrieme.pignons >= Math.floor((quatrieme.km / 1000) * p.pignons.parKm) - 1, JSON.stringify(quatrieme));
  assert.ok(troisieme.pignons - quatrieme.pignons >= p.pignons.par100mDplus, JSON.stringify({ troisieme, quatrieme }));
});
