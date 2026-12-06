// Affichage sans réseau (phase 10) : l'app anime la dernière chronologie reçue, puis invite à se reconnecter.
import assert from "node:assert/strict";
import { test } from "node:test";
import { finChronologie, instant, messageHorsLigne, positionAnonyme } from "../app/src/trace.ts";
import type { VueEtat } from "../serveur/jeu.ts";

const T = Date.parse("2027-04-06T07:00:00Z");
const MIN = 60_000;

/** Chronologie de 6 h, un point toutes les 5 min, à 24 km/h (2 km par pas). */
const vue = {
  etape: { parcouruM: 0 },
  coureur: { energie: 100, estomac: 0, vitesseKmh: 24, statut: "roule" },
  chronologie: Array.from({ length: 73 }, (_, k) => ({
    t: new Date(T + k * 5 * MIN).toISOString(),
    parcouruM: k * 2000,
    energie: 100 - k * 0.5,
    estomac: 0,
    vitesseKmh: 24,
    statut: "roule",
  })),
} as unknown as VueEtat;

test("P10-C4 : sans réseau, le coureur continue d'avancer pendant plusieurs heures", () => {
  const fin = finChronologie(vue);
  assert.equal(fin, T + 6 * 60 * MIN);
  let avant = -1;
  for (let h = 0; h <= 6; h++) {
    const d = instant(vue, T + h * 60 * MIN).parcouruM;
    assert.ok(d > avant, `avance encore à ${h} h`);
    avant = d;
  }
  assert.equal(instant(vue, T + 3 * 60 * MIN + 150_000).parcouruM, 72_000 + 1000, "interpolé entre deux points (36 pas de 2 km, puis un demi-pas)");
  assert.equal(messageHorsLigne(vue, T + 3 * 60 * MIN, true), "Pas de réseau : ton coureur continue d'avancer.");
  assert.equal(messageHorsLigne(vue, T + 3 * 60 * MIN, false), null, "rien en ligne");
});

test("P10-C6 : au-delà de la chronologie reçue, invitation à se reconnecter", () => {
  const fin = finChronologie(vue);
  assert.equal(instant(vue, fin + 60 * MIN).parcouruM, instant(vue, fin).parcouruM, "il ne s'invente pas de chemin");
  const m = messageHorsLigne(vue, fin + MIN, true);
  assert.match(m ?? "", /reconnecte-toi/);
  assert.match(m ?? "", /depuis .*\d\d h \d\d/);
  assert.equal(messageHorsLigne(vue, fin + MIN, false), null, "en ligne, l'app redemande l'état elle-même");
});

test("peloton : position interpolée sur la trace, bornée aux extrémités", () => {
  const trace = [
    { t: new Date(T).toISOString(), lon: 2, lat: 48 },
    { t: new Date(T + 5 * MIN).toISOString(), lon: 2.1, lat: 48.2 },
  ];
  assert.deepEqual(positionAnonyme(trace, T - MIN), [2, 48]);
  const [lon, lat] = positionAnonyme(trace, T + 150_000);
  assert.ok(Math.abs(lon - 2.05) < 1e-9 && Math.abs(lat - 48.1) < 1e-9);
  assert.deepEqual(positionAnonyme(trace, T + 60 * MIN), [2.1, 48.2]);
  assert.deepEqual(positionAnonyme([], T), [0, 0]);
});
