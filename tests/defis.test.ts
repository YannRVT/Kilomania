// Défis quotidiens (phase 12) : 3 par jour local, adaptés au niveau 1 la première semaine, remplacés à minuit.
import assert from "node:assert/strict";
import { test } from "node:test";
import { intituleDefi, tirerDefis } from "../moteur/defis.ts";
import { appliquer, avancer, jourLocal, nouveauCoureur } from "../moteur/moteur.ts";
import type { EtatCoureur, Segment } from "../moteur/types.ts";
import { contexte, p, T0 } from "./aides.ts";

const calme = { ...contexte(), meteo: () => ({ ventKmh: 0, ventVersDeg: 0, pluie: false, temperatureC: 15 }) };
const dec = p.simulation.decalageHoraireMin;
const plat = (n: number): Segment[] => Array.from({ length: n }, () => ({ longueurM: 100, pente: 0, altitude: 100, x: 0, y: 0, cap: 0 }) as Segment);

/** Un coureur créé à 7 h locales, puis avancé d'une minute (les défis du jour sont tirés). */
function coureur(): EtatCoureur {
  const debut = (jourLocal(T0, dec) * 1440 - dec) + 7 * 60;
  return avancer(nouveauCoureur(debut, p, dec), debut + 1, calme).etat;
}

test("P12-C4 : un nouveau jour, 3 défis de types différents, un par difficulté", () => {
  const e = coureur();
  const d = e.defis!;
  assert.equal(d.jour, jourLocal(e.t, dec));
  assert.equal(d.liste.length, 3);
  assert.equal(new Set(d.liste.map((x) => x.type)).size, 3);
  assert.deepEqual(d.liste.map((x) => x.pignons), [p.defis.pignons.facile, p.defis.pignons.moyen, p.defis.pignons.dur]);
  assert.ok(d.liste.every((x) => !x.reussi && x.progres === 0));
});

test("P12-C4 : adaptés au niveau 1 la première semaine, normaux ensuite", () => {
  const e = coureur();
  const jour = jourLocal(e.t, dec);
  const premier = tirerDefis(e, jour, p);
  assert.equal(premier.debutant, true);
  premier.liste.forEach((x, i) => assert.equal(x.cible, p.defis.cibles[x.type].debutant[i]));
  const huitieme = tirerDefis(e, jour + 7, p);
  assert.equal(huitieme.debutant, false);
  huitieme.liste.forEach((x, i) => assert.equal(x.cible, p.defis.cibles[x.type].normal[i]));
  // Déterministe : mêmes défis pour le même coureur et le même jour.
  assert.deepEqual(tirerDefis(e, jour, p), premier);
});

test("P12-C5 : un défi réussi est marqué réussi et ses pignons sont crédités, une seule fois", () => {
  const e = coureur();
  // On force un défi de km facile à atteindre pour le test.
  e.defis!.liste[0] = { type: "km", cible: 2, pignons: p.defis.pignons.facile, progres: 0, reussi: false };
  const a = appliquer({ ...e, energie: 100 }, { type: "choisirEtape", itineraire: { id: "plat", segments: plat(60) } }, calme);
  assert.equal(a.refus, undefined, JSON.stringify(a.refus));
  const r = avancer(a.etat, a.etat.t + 60, calme);
  const defi = r.etat.defis!.liste[0];
  assert.equal(defi.reussi, true);
  assert.equal(defi.progres >= 2, true);
  const tx = r.transactions.filter((t) => t.motif === "defi");
  assert.deepEqual(tx.map((t) => [t.montant, t.detail]), [[p.defis.pignons.facile, intituleDefi("km", 2)]]);
  // L'heure suivante : pas de second crédit pour le même défi.
  const r2 = avancer(r.etat, r.etat.t + 60, calme);
  assert.equal(r2.transactions.filter((t) => t.motif === "defi" && t.detail === intituleDefi("km", 2)).length, 0);
});

test("P12-C6 : à minuit, les défis non réussis sont remplacés par ceux du lendemain", () => {
  const e = coureur();
  const avant = e.defis!;
  const minuit = (avant.jour + 1) * 1440 - dec;
  const r = avancer(e, minuit + 1, calme);
  const apres = r.etat.defis!;
  assert.equal(apres.jour, avant.jour + 1);
  assert.ok(apres.liste.every((x) => !x.reussi && x.progres === 0));
  assert.deepEqual(apres.liste.map((x) => x.type), tirerDefis(r.etat, avant.jour + 1, p).liste.map((x) => x.type));
  // Les compteurs repartent de minuit.
  assert.equal(apres.depart.distanceM, r.etat.distanceM);
});
