// Ligues (phase 14) : semaine de Paris, score km + D+/50 m, montées et descentes, récompenses.
import assert from "node:assert/strict";
import { test } from "node:test";
import { palierSuivant, recompense, resultat, tailleZone } from "../moteur/ligues.ts";
import { appliquer, avancer, crediterLigue, nouveauCoureur, scoreDeSemaine } from "../moteur/moteur.ts";
import { semaineDe } from "../moteur/semaine.ts";
import type { Segment } from "../moteur/types.ts";
import { contexte, p, T0 } from "./aides.ts";

const m = (iso: string) => Date.parse(iso) / 60_000;
const iso = (t: number) => new Date(t * 60_000).toISOString();
const calme = { ...contexte(), meteo: () => ({ ventKmh: 0, ventVersDeg: 0, pluie: false, temperatureC: 15 }) };

test("semaine de Paris : du lundi 0 h au lundi suivant, heure d'été et d'hiver", () => {
  const ete = semaineDe(m("2027-04-07T12:00:00Z"));
  assert.deepEqual([iso(ete.debut), iso(ete.fin)], ["2027-04-04T22:00:00.000Z", "2027-04-11T22:00:00.000Z"]);
  const hiver = semaineDe(m("2026-12-09T12:00:00Z"));
  assert.deepEqual([iso(hiver.debut), iso(hiver.fin)], ["2026-12-06T23:00:00.000Z", "2026-12-13T23:00:00.000Z"]);
  // Semaine du passage à l'heure d'été (dimanche 28 mars 2027) : elle commence en hiver, finit en été.
  const bascule = semaineDe(m("2027-03-25T12:00:00Z"));
  assert.deepEqual([iso(bascule.debut), iso(bascule.fin)], ["2027-03-21T23:00:00.000Z", "2027-03-28T22:00:00.000Z"]);
  // Dimanche 23 h 59 de Paris appartient encore à la semaine ; lundi 0 h à la suivante.
  assert.equal(semaineDe(hiver.fin - 1).debut, hiver.debut);
  assert.equal(semaineDe(hiver.fin).debut, hiver.fin);
});

const pente = (n: number, pct: number): Segment[] =>
  Array.from({ length: n }, () => ({ longueurM: 100, pente: pct, altitude: 100, x: 0, y: 0, cap: 0 }) as Segment);

test("P14-C2 et invariant : le score monte de km + D+/50 m et ne diminue jamais dans la semaine", () => {
  // Coureur créé à 9 h, heure de Paris : il roule.
  const e0 = nouveauCoureur(m("2027-04-06T07:00:00Z"), p, 120);
  const a = appliquer({ ...e0, energie: 100 }, { type: "choisirEtape", itineraire: { id: "cote", segments: pente(100, 4) } }, calme);
  assert.equal(a.refus, undefined);
  let e = a.etat;
  let precedent = 0;
  for (let k = 0; k < 8; k++) {
    e = avancer(e, e.t + 15, calme).etat;
    const s = scoreDeSemaine(e, e.ligue!.debut)!;
    assert.ok(s >= precedent, `${s} < ${precedent}`);
    precedent = s;
  }
  const km = (e.distanceM - e0.distanceM) / 1000;
  const dplus = e.dplusM - e0.dplusM;
  assert.ok(km > 1 && dplus > 40, JSON.stringify({ km, dplus }));
  assert.ok(Math.abs(e.ligue!.score - (km + dplus / p.ligues.metresDplusParPoint)) < 1e-6);
});

test("fin de semaine : le score passe dans l'historique et la nouvelle semaine repart de zéro", () => {
  const e0 = nouveauCoureur(T0, p, 120);
  const e = { ...e0, ligue: { ...e0.ligue!, score: 123 } };
  const apres = avancer(e, e.ligue.fin + 5, calme).etat;
  assert.equal(apres.ligue!.debut, e.ligue.fin);
  assert.equal(apres.ligue!.score, 0);
  assert.equal(scoreDeSemaine(apres, e.ligue.debut), 123);
});

test("récompense de ligue : versée une seule fois par semaine", () => {
  const e = nouveauCoureur(T0, p, 120);
  const semaine = e.ligue!.debut;
  const a = crediterLigue(e, 300, semaine, "Ligue bronze");
  assert.equal(a.etat.pignons, e.pignons + 300);
  assert.deepEqual(a.transactions.map((x) => [x.motif, x.montant]), [["ligue", 300]]);
  const b = crediterLigue(a.etat, 300, semaine, "Ligue bronze");
  assert.equal(b.etat.pignons, a.etat.pignons);
  assert.equal(b.transactions.length, 0);
});

test("P14-C3 : zones de montée et de descente, 5 dans un groupe de 30, sans chevauchement dans un petit groupe", () => {
  assert.equal(tailleZone(30, p), 5);
  assert.equal(tailleZone(7, p), 3);
  assert.equal(tailleZone(1, p), 0);
  assert.deepEqual([1, 5, 6, 25, 26, 30].map((r) => resultat(r, 30, "argent", p)), ["monte", "monte", "reste", "reste", "descend", "descend"]);
});

test("P14-C4 à C6 : monter, descendre ; Bronze ne descend pas, Diamant ne monte pas", () => {
  assert.equal(palierSuivant("bronze", resultat(1, 30, "bronze", p), p), "argent");
  assert.equal(palierSuivant("or", resultat(30, 30, "or", p), p), "argent");
  assert.equal(resultat(30, 30, "bronze", p), "reste");
  assert.equal(palierSuivant("bronze", resultat(30, 30, "bronze", p), p), "bronze");
  assert.equal(resultat(1, 30, "diamant", p), "reste");
  assert.equal(palierSuivant("diamant", resultat(1, 30, "diamant", p), p), "diamant");
});

test("récompenses : de 200 (dernier Bronze) à 2 000 (premier Diamant), décroissantes avec le rang", () => {
  assert.equal(recompense(1, 30, "diamant", p), 2000);
  assert.equal(recompense(30, 30, "bronze", p), 200);
  for (let r = 1; r < 30; r++) assert.ok(recompense(r, 30, "or", p) >= recompense(r + 1, 30, "or", p));
});

test("classements (phase 15) : km et D+ de la semaine suivent le score de ligue et passent dans l'historique", async () => {
  const { totauxDeSemaine, accorderBadge } = await import("../moteur/moteur.ts");
  const e0 = nouveauCoureur(m("2027-04-06T07:00:00Z"), p, 120);
  let e = appliquer({ ...e0, energie: 100 }, { type: "choisirEtape", itineraire: { id: "cote", segments: pente(100, 4) } }, calme).etat;
  e = avancer(e, e.t + 60, calme).etat;
  const tot = totauxDeSemaine(e, e.ligue!.debut)!;
  assert.ok(Math.abs(tot.km - (e.distanceM - e0.distanceM) / 1000) < 1e-6);
  assert.ok(Math.abs(tot.dplus - (e.dplusM - e0.dplusM)) < 1e-6);
  assert.ok(Math.abs(e.ligue!.score - (tot.km + tot.dplus / p.ligues.metresDplusParPoint)) < 1e-6);
  const debut = e.ligue!.debut;
  const apres = avancer(e, e.ligue!.fin + 5, calme).etat;
  assert.deepEqual(totauxDeSemaine(apres, debut), totauxDeSemaine(avancer(e, e.ligue!.fin - 1, calme).etat, debut));
  assert.deepEqual(totauxDeSemaine(apres, apres.ligue!.debut), { km: 0, dplus: 0 });
  // Badge accordé une seule fois : la date du premier déblocage reste.
  const b = accorderBadge(apres, "special:top100");
  assert.equal(accorderBadge({ ...b, t: b.t + 100 }, "special:top100").badges!["special:top100"], b.badges!["special:top100"]);
});
