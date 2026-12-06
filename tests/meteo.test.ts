// Phase 7 : météo dans le moteur. Neige au col, blocage au pied, invariants de zone.
import assert from "node:assert/strict";
import { test } from "node:test";
import { generateur } from "../moteur/alea.ts";
import { colFerme, creerMeteo, type Meteo, type SourceMeteo } from "../moteur/meteo.ts";
import { appliquer, avancer, nouveauCoureur } from "../moteur/moteur.ts";
import type { EtatCoureur, Itineraire, Segment } from "../moteur/types.ts";
import { p, T0 } from "./aides.ts";

const SEC: Meteo = { ventKmh: 0, ventVersDeg: 0, pluie: false, temperatureC: 5 };
const NEIGE: Meteo = { ventKmh: 0, ventVersDeg: 0, pluie: true, temperatureC: 0 };

/** Il neige partout jusqu'à `fin` (exclue), puis temps sec. */
const neigeJusqua = (fin: number): SourceMeteo => (_x, _y, t) => (t < fin ? NEIGE : SEC);

/** 2 km de plat, puis une montée de 1 km à 8 % jusqu'à `sommetM` d'altitude, puis 500 m de plat. */
function etapeAvecCol(sommetM: number): Itineraire {
  const seg = (altitude: number, pente: number, extra: Partial<Segment> = {}): Segment => ({
    longueurM: 100,
    pente,
    altitude,
    x: 600,
    y: 6800,
    cap: 90,
    ...extra,
  });
  const pied = sommetM - 80;
  const segments: Segment[] = [];
  for (let i = 0; i < 20; i++) segments.push(seg(pied, 0));
  for (let i = 0; i < 10; i++)
    segments.push(seg(pied + 8 * i, 8, { col: { id: "col:test", categorie: "4" }, ...(i === 9 ? { sommet: true } : {}) }));
  for (let i = 0; i < 5; i++) segments.push(seg(sommetM, 0));
  return { id: "etape-col", segments };
}

/** Coureur réveillé, en forme, qui part à 8 h (heure locale). */
function coureurAuDepart(it: Itineraire, meteo: SourceMeteo): EtatCoureur {
  const ctx = { p, meteo };
  const e = avancer(nouveauCoureur(T0, p, p.simulation.decalageHoraireMin), T0 + 8 * 60, ctx).etat;
  const a = appliquer(e, { type: "choisirEtape", itineraire: it }, ctx);
  assert.equal(a.refus, undefined);
  return a.etat;
}

const DISTANCE_PIED = 20 * 100;

test("colFerme : au-dessus de 1 500 m, fermé tant qu'il a neigé dans les 24 dernières heures", () => {
  const fin = T0 + 600;
  const m = neigeJusqua(fin);
  assert.equal(colFerme(m, 0, 0, 1600, fin - 1, p), true);
  assert.equal(colFerme(m, 0, 0, 1600, fin + 23 * 60, p), true);
  assert.equal(colFerme(m, 0, 0, 1600, fin + 24 * 60, p), false);
  assert.equal(colFerme(m, 0, 0, 1400, fin - 1, p), false, "sous 1 500 m, jamais fermé");
  // Pluie trop chaude pour neiger au sommet : ouvert.
  const pluieChaude: SourceMeteo = () => ({ ...NEIGE, temperatureC: 15 });
  assert.equal(colFerme(pluieChaude, 0, 0, 1600, fin, p), false);
});

test("col fermé : le coureur s'arrête au pied (statut neige), puis repart seul à la réouverture", () => {
  const it = etapeAvecCol(1600);
  const finNeige = T0 + 10 * 60;
  const meteo = neigeJusqua(finNeige);
  const ctx = { p, meteo };
  const e = coureurAuDepart(it, meteo);

  const bloque = avancer(e, e.t + 60, ctx);
  assert.equal(bloque.etat.statut, "neige");
  assert.equal(bloque.etat.colFerme, "col:test");
  assert.ok(Math.abs(bloque.etat.distanceM - (e.distanceM + DISTANCE_PIED)) < 1e-6, "arrêté exactement au pied");
  assert.deepEqual(
    bloque.evenements.filter((x) => x.type === "colFerme").map((x) => x.type === "colFerme" && x.id),
    ["col:test"],
  );

  // Toujours au pied juste avant la réouverture (24 h après la dernière neige), même énergie que le repos.
  const reouverture = finNeige + p.meteo.neigeFermetureH * 60;
  const avant = avancer(bloque.etat, reouverture - 1, ctx);
  assert.ok(Math.abs(avant.etat.distanceM - bloque.etat.distanceM) < 1e-6);
  assert.ok(["neige", "nuit"].includes(avant.etat.statut), avant.etat.statut);

  // Une fois le col rouvert et le coureur réveillé, il passe le sommet.
  const apres = avancer(avant.etat, reouverture + 12 * 60, ctx);
  assert.ok(apres.evenements.some((x) => x.type === "col" && x.id === "col:test"));
  assert.equal(apres.etat.colFerme, null);
});

test("col sous 1 500 m : pas de fermeture, même sous la neige", () => {
  const meteo = neigeJusqua(Infinity);
  const e = coureurAuDepart(etapeAvecCol(1400), meteo);
  const r = avancer(e, e.t + 120, { p, meteo });
  assert.ok(r.evenements.some((x) => x.type === "col"));
  assert.ok(!r.evenements.some((x) => x.type === "colFerme"));
});

test("changer d'étape devant un col fermé libère le coureur", () => {
  const meteo = neigeJusqua(Infinity);
  const ctx = { p, meteo };
  const e = coureurAuDepart(etapeAvecCol(1600), meteo);
  const bloque = avancer(e, e.t + 60, ctx).etat;
  assert.equal(bloque.statut, "neige");
  const plat = { id: "plat", segments: etapeAvecCol(1600).segments.slice(0, 20) };
  const a = appliquer({ ...bloque, dernierChangementItineraire: null }, { type: "choisirEtape", itineraire: plat }, ctx);
  assert.equal(a.etat.statut, "roule");
  assert.equal(a.etat.colFerme, null);
});

test("découpage : le blocage et la réouverture ne dépendent pas du découpage du temps", () => {
  const it = etapeAvecCol(1600);
  const meteo = neigeJusqua(T0 + 10 * 60);
  const ctx = { p, meteo };
  const e = coureurAuDepart(it, meteo);
  const t2 = e.t + 40 * 60;
  const direct = avancer(e, t2, ctx);
  const rng = generateur(7);
  let etat = e;
  const evenements = [];
  while (etat.t < t2) {
    const r = avancer(etat, Math.min(t2, etat.t + 1 + Math.floor(rng() * 240)), ctx);
    etat = r.etat;
    evenements.push(...r.evenements);
  }
  assert.deepEqual(etat, direct.etat);
  assert.deepEqual(evenements, direct.evenements);
});

test("invariant P7 : même zone et même heure donnent la même météo, où que l'on soit dans la zone", () => {
  const rng = generateur(3);
  const zone = p.meteo.zoneKm;
  for (let k = 0; k < 300; k++) {
    // Deux sources distinctes (deux serveurs) avec la même graine.
    const a = creerMeteo(p.meteo.graineServeur, p);
    const b = creerMeteo(p.meteo.graineServeur, p);
    const ix = Math.floor(rng() * 40) - 20;
    const iy = Math.floor(rng() * 40) + 120;
    const h = Math.floor(T0 / 60) + Math.floor(rng() * 24 * 60);
    const point = () => [(ix + rng()) * zone, (iy + rng()) * zone, h * 60 + Math.floor(rng() * 60)] as const;
    assert.deepEqual(a(...point()), b(...point()));
  }
});
