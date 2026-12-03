// P2-C4 : un joueur touche une ville, il voit la distance, le D+, le profil d'altitude, la liste des cols
// et la durée estimée avant de valider.
import assert from "node:assert/strict";
import { test } from "node:test";
import { etapesEnBase, joueurAvecApercu } from "./aides.ts";

test("P2-C4 : l'aperçu vers Chevreuse donne distance, D+, profil, côtes et durée, sans valider", async () => {
  const { j, apercu } = await joueurAvecApercu("78160"); // Chevreuse, au cœur des côtes de la vallée
  assert.equal(apercu.statut, 200, JSON.stringify(apercu.corps));
  const a = apercu.corps;
  assert.match(a.arrivee.nom, /Chevreuse/);
  assert.ok(a.distanceM > 25_000 && a.distanceM < 60_000, `distance ${a.distanceM}`);
  assert.ok(a.dplusM > 50, `D+ ${a.dplusM}`);
  // Profil : altitude et distance cumulée à chaque point ; la distance annoncée est celle du dernier point.
  assert.ok(a.points.length > 200);
  assert.equal(a.points.at(-1)[3], a.distanceM);
  const alts = a.points.map((q: number[]) => q[2]);
  assert.ok(Math.max(...alts) - Math.min(...alts) > 60, "relief de la vallée de Chevreuse visible");
  assert.ok(alts.every((x: number) => x > 0 && x < 300));
  // Côtes : liste (éventuellement vide) aux champs complets.
  assert.ok(Array.isArray(a.cols));
  for (const c of a.cols) {
    assert.ok(c.nom && ["4", "3", "2", "1", "HC"].includes(c.categorie));
    assert.ok(c.longueurM > 0 && c.pentePct > 0 && c.sommetM > 0 && c.sommetM <= a.distanceM);
  }
  assert.ok(a.dureeEstimeeMin > 60 && a.dureeEstimeeMin < 4 * 60, `durée ${a.dureeEstimeeMin} min`);
  assert.ok(Date.parse(a.arriveePrevue) > Date.parse("2027-04-06T07:00:00Z"));

  // Rien n'est engagé : le coureur n'a pas d'étape en cours.
  const etat = await j.appel("GET", "/etat", undefined, "2027-04-06T07:30:00Z");
  assert.equal(etat.corps.etape, null);
  assert.deepEqual((await etapesEnBase(j.id)).map((e) => e.statut), ["apercu"]);
});
