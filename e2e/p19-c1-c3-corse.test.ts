// P19-C1 : dans un port relié à la Corse, le choix d'étape propose des destinations en Corse, traversée comprise.
// P19-C2 : une étape avec ferry montre la traversée (instantanée) et le coureur repart du port corse.
// P19-C3 : en Corse, aucun km ajouté pour la traversée.
// Invariant : aucun km ni pignon de km pendant une traversée (tests/ferry.test.ts pour le moteur).
import assert from "node:assert/strict";
import { test } from "node:test";
import { distanceM, inscription, iso, nouveauCompte, placerCoureurEnVille, pseudoUnique, T0, VERSAILLES, type Joueur } from "./aides.ts";

const MARSEILLE = "13055";
const AJACCIO = "2A004";
const CORTE = "2B096";
const MIN = 60_000;

async function joueur(): Promise<Joueur> {
  const j = await nouveauCompte();
  const r = await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(T0));
  if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
  return j;
}
const enCorse = (q: { lon: number; lat: number }) => q.lat > 41.3 && q.lat < 43.1 && q.lon > 8.5 && q.lon < 9.6;

test("P19-C1 à C3 : de Marseille vers la Corse, traversée instantanée et sans km, puis la route corse", async () => {
  const j = await joueur();
  await placerCoureurEnVille(j.id, MARSEILLE);

  // C1 : les ports corses reliés à Marseille, traversée instantanée.
  const villes = (await j.appel("GET", "/villes", undefined, iso(T0))).corps;
  const ferry = villes.ferry as { code: string; nom: string; depuis: string }[];
  assert.ok(ferry.some((v) => v.code === AJACCIO), JSON.stringify(ferry));
  assert.ok(ferry.every((v) => v.depuis === "Marseille"));

  // Le port lui-même : la traversée seule, 0 km.
  const ajaccio = await j.appel("POST", "/etapes/apercu", { ville: AJACCIO }, iso(T0));
  assert.equal(ajaccio.statut, 200, JSON.stringify(ajaccio.corps));
  assert.deepEqual(ajaccio.corps.ferry, { depart: "Marseille", arrivee: "Ajaccio" });
  assert.equal(ajaccio.corps.distanceM, 0);

  // Une ville de l'intérieur : la route part du port corse le plus proche ; la traversée ne compte pas.
  const a = await j.appel("POST", "/etapes/apercu", { ville: CORTE }, iso(T0));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  assert.equal(a.corps.ferry?.depart, "Marseille");
  const routeM = a.corps.distanceM as number;
  assert.ok(routeM > 10_000 && routeM < 150_000, `${routeM} m`);
  const [p0, p1] = a.corps.points as [number, number, number, number][];
  assert.equal(p0[3], 0);
  assert.equal(p1[3], 0, "la traversée ne prend aucune distance");
  assert.ok(enCorse({ lon: p1[0], lat: p1[1] }));

  const avant = (await j.appel("GET", "/etat", undefined, iso(T0))).corps;
  assert.equal((await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(T0))).statut, 200);

  // C2 : l'étape montre la traversée ; dès le départ, le coureur est en Corse.
  const t1 = T0 + 2 * MIN;
  const e1 = (await j.appel("GET", "/etat", undefined, iso(t1))).corps;
  assert.deepEqual(e1.etape.ferry, { depart: "Marseille", arrivee: a.corps.ferry.arrivee });
  assert.ok(enCorse(e1.coureur.position), JSON.stringify(e1.coureur.position));

  // C3 : après une heure de route, les km ajoutés sont ceux de la route seule (≈ 30 km/h au plus).
  const t2 = T0 + 60 * MIN;
  const e2 = (await j.appel("GET", "/etat", undefined, iso(t2))).corps;
  const ajoutesM = e2.coureur.distanceTotaleM - avant.coureur.distanceTotaleM;
  assert.ok(ajoutesM > 0 && ajoutesM < 40_000, `${ajoutesM} m en une heure`);
  assert.ok(Math.abs(e2.etape.parcouruM - ajoutesM) < 500, JSON.stringify({ parcouru: e2.etape.parcouruM, ajoutesM }));
  assert.ok(enCorse(e2.coureur.position));
  assert.ok(distanceM(e2.coureur.position, avant.coureur.position) > 150_000, "bien de l'autre côté de la mer");
});

test("vers la Corse hors d'un port : refus lisible avec les ports reliés", async () => {
  const j = await joueur();
  await placerCoureurEnVille(j.id, VERSAILLES);
  const r = await j.appel("POST", "/etapes/apercu", { ville: AJACCIO }, iso(T0));
  assert.equal(r.statut, 422);
  assert.equal(r.corps.code, "ferry_port");
  assert.match(r.corps.message, /Marseille/);
  assert.deepEqual((await j.appel("GET", "/villes", undefined, iso(T0))).corps.ferry, []);
});
