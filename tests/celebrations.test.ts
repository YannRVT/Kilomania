// Célébrations (phase 30) : un événement n'est célébré qu'une fois ; plusieurs d'un coup font un seul récapitulatif.
import assert from "node:assert/strict";
import { test } from "node:test";
import { aCelebrer, MEMOIRE_MAX, textes } from "../app/src/celebrations.ts";
import type { Gain } from "../serveur/jeu.ts";
import type { VueLigue } from "../serveur/ligues.ts";

const col = (n: string, t: string): Gain => ({ t, motif: "col", montant: 150, libelle: n });
const ville: Gain = { t: "2026-12-17T10:00:00Z", motif: "ville", montant: 50, libelle: "Annecy" };
const badge: Gain = { t: "2026-12-17T10:05:00Z", motif: "badge", montant: 200, libelle: "Premier col" };
const defi: Gain = { t: "2026-12-17T10:06:00Z", motif: "defi", montant: 30, libelle: "Rouler 20 km" };
const ligue = (resultat: "monte" | "reste" | "descend", semaine = "2026-12-14T00:00:00Z") =>
  ({ semaine: { debut: semaine, fin: "" }, palier: "argent", membres: [], zones: { montee: 0, descente: 0 }, dernierResultat: { palier: "bronze", rang: 1, taille: 10, resultat, palierSuivant: "argent", recompense: 500 } }) as unknown as VueLigue;

test("premier lancement : l'historique est mémorisé, rien n'est célébré", () => {
  const r = aCelebrer([col("Col de la Croix", "2026-12-17T09:00:00Z"), ville], ligue("monte"), null);
  assert.equal(r.celebration, null);
  assert.equal(r.deja.length, 3);
});

test("P30-C1 / C2 : un col, une ville, un badge ou une montée en ligue nouveaux sont célébrés avec leur nom", () => {
  const c1 = col("Col de la Croix", "2026-12-17T09:00:00Z");
  const r = aCelebrer([c1], null, []);
  assert.deepEqual(r.celebration, { type: "seul", moment: { type: "col", nom: "Col de la Croix", montant: 150 } });
  assert.deepEqual(textes(r.celebration!), { titre: "Col franchi", ligne: "Col de la Croix · +150 pignons" });
  assert.equal(textes(aCelebrer([ville], null, []).celebration!).titre, "Nouvelle ville");
  assert.equal(textes(aCelebrer([badge], null, []).celebration!).ligne, "Premier col · +200 pignons");
  assert.deepEqual(textes(aCelebrer([], ligue("monte"), []).celebration!), { titre: "Montée en ligue", ligne: "Tu passes en argent · +500 pignons" });
});

test("pas de célébration pour un défi, une ligue où l'on reste ou d'où l'on descend", () => {
  assert.equal(aCelebrer([defi], ligue("reste"), []).celebration, null);
  assert.equal(aCelebrer([], ligue("descend"), []).celebration, null);
});

test("P30-C3 : plusieurs cols au retour, une seule célébration récapitulative", () => {
  const gains = [col("Col A", "2026-12-17T08:00:00Z"), col("Col B", "2026-12-17T08:30:00Z"), col("Col C", "2026-12-17T09:00:00Z"), ville];
  const r = aCelebrer(gains, ligue("monte"), []);
  assert.deepEqual(r.celebration, { type: "recap", cols: 3, villes: 1, badges: 0, ligue: { type: "ligue", palier: "argent", recompense: 500 }, pignons: 3 * 150 + 50 + 500 });
  assert.deepEqual(textes(r.celebration!), { titre: "Pendant ton absence", ligne: "3 cols, 1 nouvelle ville, une montée en ligue · +1000 pignons" });
});

test("invariant : un événement donné n'est célébré qu'une fois", () => {
  const c1 = col("Col A", "2026-12-17T08:00:00Z");
  let deja: string[] = [];
  const vus: string[] = [];
  // Les gains arrivent un par un ; on rappelle à chaque rafraîchissement, parfois sans rien de nouveau.
  const flux = [[c1], [c1], [c1, ville], [c1, ville], [badge, c1, ville]];
  for (const gains of flux) {
    const r = aCelebrer(gains, ligue("monte"), deja);
    deja = r.deja;
    if (r.celebration?.type === "seul") vus.push(JSON.stringify(r.celebration.moment));
    if (r.celebration?.type === "recap") vus.push("recap");
  }
  // Premier appel : le col et la ligue arrivent ensemble (récap), puis la ville, puis le badge.
  assert.deepEqual(vus.length, 3);
  assert.equal(new Set(vus).size, vus.length, "aucun moment rejoué");
  // Même ligue la semaine suivante : nouvelle montée, nouvelle célébration.
  assert.equal(aCelebrer([], ligue("monte", "2026-12-21T00:00:00Z"), deja).celebration?.type, "seul");
});

test("la mémoire reste bornée", () => {
  const gains = Array.from({ length: 300 }, (_, i) => col(`Col ${i}`, `2026-12-17T00:${String(i % 60).padStart(2, "0")}:${i}Z`));
  assert.ok(aCelebrer(gains, null, []).deja.length <= MEMOIRE_MAX);
});
