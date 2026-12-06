// P7-C4 : un joueur consulte une étape qui passe par un col fermé par la neige, il voit un avertissement avant de valider.
// S'il valide quand même, le coureur s'arrête au pied du col (statut « neige ») tant que le col est fermé.
// Pas de col au-dessus de 1 500 m dans nos données (Nord de la France) : un serveur de test abaisse
// le seuil d'altitude et force un hiver neigeux sur le Morvan (Arleuf → Château-Chinon, un col).
import assert from "node:assert/strict";
import { test } from "node:test";
import { ARLEUF, CHATEAU_CHINON, demarrerServeur, inscription, iso, nouveauCompte, placerCoureurEnVille, pseudoUnique, T0 } from "./aides.ts";

const HIVER = [
  "meteo.neigeAltitudeMinM=0",
  "meteo.temperatureMoyenneC=-25",
  "meteo.frontPluie=1",
  "meteo.frontsParCelluleParJour=[6,6]",
  "meteo.frontRayonKm=[600,600]",
  "meteo.frontDureeH=[48,48]",
];

async function apercuMorvan(base?: string) {
  const j = await nouveauCompte(base);
  const r = await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(T0));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  await placerCoureurEnVille(j.id, ARLEUF);
  const a = await j.appel("POST", "/etapes/apercu", { ville: CHATEAU_CHINON }, iso(T0));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  return { j, apercu: a.corps };
}

test("P7-C4 : col fermé par la neige, avertissement avant validation ; validé, le coureur s'arrête au pied", async () => {
  const { j, apercu } = await apercuMorvan(await demarrerServeur(undefined, HIVER));
  const v0 = apercu.variantes[0];
  assert.ok(v0.cols.length > 0, "l'étape passe par un col");
  assert.ok(v0.colsFermes.length > 0, `avertissement attendu : ${JSON.stringify(v0.colsFermes)}`);
  const ferme = v0.colsFermes[0];
  const col = v0.cols.find((c: { id: string }) => c.id === ferme.id);
  assert.ok(col, "le col fermé est un col de l'étape");
  assert.equal(ferme.nom, col.nom);
  assert.equal(v0.arriveePrevue, null, "pas d'arrivée prévue derrière un col fermé");

  const v = await j.appel("POST", `/etapes/${v0.id}/valider`, undefined, iso(T0));
  assert.equal(v.statut, 200, JSON.stringify(v.corps));
  const arret = Date.parse(ferme.arretPrevu);
  const a1 = (await j.appel("GET", "/etat", undefined, iso(arret + 10 * 60_000))).corps;
  assert.equal(a1.coureur.statut, "neige");
  assert.deepEqual(a1.coureur.colFerme, { id: ferme.id, nom: ferme.nom });
  const a2 = (await j.appel("GET", "/etat", undefined, iso(arret + 70 * 60_000))).corps;
  assert.equal(a2.etape.parcouruM, a1.etape.parcouruM, "le coureur reste au pied du col");
  assert.ok(a1.etape.parcouruM < col.sommetM);
});

test("P7-C4 : même étape, météo réelle : le col (sous 1 500 m) reste ouvert, aucun avertissement", async () => {
  const { apercu } = await apercuMorvan();
  for (const v of apercu.variantes) assert.deepEqual(v.colsFermes, []);
});
