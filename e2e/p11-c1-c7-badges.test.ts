// P11-C1 : premier passage d'un col catégorisé : badge de ce col et ses pignons.
// P11-C2 : 100 km cumulés : badge du palier 100 km.
// P11-C3 : Palmarès : régions traversées colorées (l'API donne les régions visitées).
// P11-C4 : Palmarès : prochain badge et progression.
// P11-C5 : nouveau joueur : carte vierge et premiers badges à viser.
// P11-C6 : 8 849 m de D+ sur un même col en 48 h : badge Everesting.
// P11-C7 : repasser un col déjà badgé ne redonne pas le badge.
// Scénario du Morvan : Arleuf → Château-Chinon (au moins un col), retour, puis de nouveau l'aller.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  ARLEUF,
  CHATEAU_CHINON,
  coureurEnRoute,
  etapeComplete,
  inscription,
  iso,
  jusqua,
  modifierEtat,
  nouveauCompte,
  placerCoureurEnVille,
  pseudoUnique,
  T0,
} from "./aides.ts";

const p = JSON.parse(readFileSync(new URL("../config/parametres.json", import.meta.url), "utf8"));
const BOURGOGNE_FC = "27";

type Badge = { id: string; famille: string; nom: string; pignons: number; le: string };
type Palmares = {
  badges: Badge[];
  regions: Record<string, string>;
  collections: { famille: string; obtenus: number; total: number | null }[];
  prochains: { id: string; nom: string; actuel: number; cible: number; unite: string }[];
};
type Gain = { t: string; motif: string; montant: number; libelle: string | null };

const morvan = (async () => {
  const j = await nouveauCompte();
  const cree = await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(T0));
  if (cree.statut !== 200) throw new Error(JSON.stringify(cree.corps));
  const vierge = (await j.appel("GET", "/palmares", undefined, iso(T0))) as { statut: number; corps: Palmares };
  await placerCoureurEnVille(j.id, ARLEUF);

  // Everesting : le coureur a déjà monté presque 8 849 m sur le premier col de l'aller dans l'heure.
  const a = await j.appel("POST", "/etapes/apercu", { ville: CHATEAU_CHINON }, iso(T0));
  if (a.statut !== 200) throw new Error(JSON.stringify(a.corps));
  const col = a.corps.cols[0] as { id: string; nom: string; categorie: string };
  if (!col) throw new Error("l'aller doit passer au moins un col catégorisé");
  await modifierEtat(j.id, (e) => ({ ...e, everest: { [col.id]: [[Math.floor(T0 / 3_600_000), p.badges.everestingM - 5]] } }));

  const aller = await etapeComplete(j, CHATEAU_CHINON, T0);
  const apresAller = (await j.appel("GET", "/palmares", undefined, iso(aller.t))).corps as Palmares;
  const retour = await etapeComplete(j, ARLEUF, aller.t);
  const aller2 = await etapeComplete(j, CHATEAU_CHINON, retour.t);
  const fin = (await j.appel("GET", "/palmares", undefined, iso(aller2.t))).corps as Palmares;
  return { col, vierge, aller, aller2, apresAller, fin };
})();

const gainsPendant = (e: { avant: { maintenant: string }; apres: { gains: Gain[] } }) =>
  e.apres.gains.filter((g) => Date.parse(g.t) > Date.parse(e.avant.maintenant));

test("P11-C5 : un nouveau joueur voit une carte vierge et les premiers badges à viser", async () => {
  const { vierge } = await morvan;
  assert.equal(vierge.statut, 200);
  assert.deepEqual(vierge.corps.badges, []);
  assert.deepEqual(vierge.corps.regions, {});
  const ids = vierge.corps.prochains.map((x) => x.id);
  for (const id of ["premier-col", "premiere-region", `km:${p.badges.paliersKm[0]}`]) assert.ok(ids.includes(id), ids.join(", "));
  assert.ok(vierge.corps.prochains.every((x) => x.actuel === 0 && x.cible > 0 && x.nom.length > 0));
  assert.ok(vierge.corps.collections.every((c) => c.obtenus === 0));
});

test("P11-C1 : premier passage d'un col catégorisé : badge du col et ses pignons", async () => {
  const { col, aller, apresAller } = await morvan;
  const badge = apresAller.badges.find((b) => b.id === col.id);
  assert.ok(badge, JSON.stringify(apresAller.badges));
  assert.equal(badge.famille, "col");
  assert.equal(badge.nom, col.nom);
  assert.equal(badge.pignons, p.badges.pignons.col[col.categorie]);
  // Le gain apparaît aussi sur l'écran de la carte, avec le nom du col.
  const gain = gainsPendant(aller).find((g) => g.motif === "badge" && g.libelle === col.nom);
  assert.deepEqual(gain && [gain.libelle, gain.montant], [col.nom, p.badges.pignons.col[col.categorie]]);
  assert.equal(apresAller.collections.find((c) => c.famille === "col")?.obtenus, aller.etape.cols.length);
});

test("P11-C7 : repasser un col déjà badgé ne redonne pas le badge", async () => {
  const { col, aller2, apresAller, fin } = await morvan;
  assert.deepEqual(gainsPendant(aller2).filter((g) => g.motif === "badge" && g.libelle === col.nom), []);
  assert.equal(fin.badges.filter((b) => b.id === col.id).length, 1);
  assert.equal(fin.badges.find((b) => b.id === col.id)?.le, apresAller.badges.find((b) => b.id === col.id)?.le);
  const ids = fin.badges.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length, "chaque badge une seule fois");
});

test("P11-C6 : 8 849 m de D+ sur un même col en 48 h : badge Everesting", async () => {
  const { aller, apresAller } = await morvan;
  const everesting = apresAller.badges.find((b) => b.id === "special:everesting");
  assert.ok(everesting, JSON.stringify(apresAller.badges.map((b) => b.id)));
  assert.equal(everesting.nom, "Everesting");
  assert.equal(everesting.pignons, p.badges.pignons.everesting);
  assert.ok(gainsPendant(aller).some((g) => g.motif === "badge" && g.libelle === "Everesting"));
});

test("P11-C3 : le Palmarès donne les régions traversées pour colorer la carte", async () => {
  const { fin } = await morvan;
  assert.deepEqual(fin.regions, { [BOURGOGNE_FC]: "visitee" });
  const region = fin.badges.find((b) => b.id === `region:${BOURGOGNE_FC}`);
  assert.equal(region?.nom, "Bourgogne-Franche-Comté");
  assert.equal(region?.pignons, p.badges.pignons.region);
});

test("P11-C4 : le Palmarès donne le prochain badge et sa progression", async () => {
  const { fin } = await morvan;
  const km = fin.prochains.find((x) => x.id === `km:${p.badges.paliersKm[0]}`);
  assert.ok(km, JSON.stringify(fin.prochains));
  assert.ok(km.actuel > 0 && km.actuel < km.cible, JSON.stringify(km));
  // Les préfectures de la région traversée : 0 sur 8 tant que Nevers, Dijon… ne sont pas visitées.
  const or = fin.prochains.find((x) => x.id === `region-or:${BOURGOGNE_FC}`);
  assert.deepEqual(or && [or.actuel, or.cible, or.unite], [0, p.badges.regions[BOURGOGNE_FC].prefectures.length, "préfectures"]);
  // Du plus avancé au moins avancé.
  const parts = fin.prochains.map((x) => x.actuel / x.cible);
  assert.deepEqual(parts, [...parts].sort((a, b) => b - a));
});

test("P11-C2 : à 100 km cumulés, le badge du palier 100 km", async () => {
  const j = await coureurEnRoute();
  await modifierEtat(j.id, (e) => ({ ...e, distanceM: 99_500 }));
  const { etat } = await jusqua(j, T0, (v) => v.progression.distanceTotaleM >= 100_000, 15, 2);
  const gain = (etat.gains as Gain[]).find((g) => g.motif === "badge" && g.libelle === "100 km");
  assert.deepEqual(gain && gain.montant, p.badges.pignons.km[0]);
  const pal = (await j.appel("GET", "/palmares", undefined, etat.maintenant)).corps as Palmares;
  assert.deepEqual(
    pal.badges.filter((b) => b.famille === "km").map((b) => [b.id, b.nom]),
    [["km:100", "100 km"]],
  );
});
