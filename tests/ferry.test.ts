// Ferry (phase 19) : un segment de longueur nulle, franchi aussitôt, sans km ni pignon de km.
import assert from "node:assert/strict";
import { test } from "node:test";
import { appliquer, avancer, nouveauCoureur } from "../moteur/moteur.ts";
import type { Segment } from "../moteur/types.ts";
import { contexte, p } from "./aides.ts";

const matin = Date.parse("2027-04-06T07:00:00Z") / 60_000;
const ferry: Segment = { longueurM: 0, pente: 0, altitude: 0, x: 900, y: 6250, cap: 120, ferry: { depart: "Marseille", arrivee: "Ajaccio" } };
const route = (n: number): Segment[] => Array.from({ length: n }, () => ({ longueurM: 100, pente: 0, altitude: 10, x: 1180, y: 6100, cap: 0 }));

test("invariant : la traversée n'ajoute ni km ni pignon de km ; seule la route compte", () => {
  const e0 = { ...nouveauCoureur(matin, p, 120), energie: 100 };
  const e = appliquer(e0, { type: "choisirEtape", itineraire: { id: "corse", segments: [ferry, ...route(50)] } }, contexte()).etat;
  const r = avancer(e, e.t + 3, contexte());
  assert.ok(r.etat.segIndex >= 1, "la traversée est franchie aussitôt");
  const km = (r.etat.distanceM - e0.distanceM) / 1000;
  assert.ok(km > 0 && km < 3 * (52 / 60) + 1e-9, `${km} km en 3 min : la route seule`);
  const pignonsKm = r.transactions.filter((t) => t.motif === "km").reduce((s, t) => s + t.montant, 0);
  assert.ok(pignonsKm <= Math.ceil(km * p.pignons.parKm));
});

test("traversée seule vers une ville portuaire : arrivée immédiate, 0 km", () => {
  const e0 = { ...nouveauCoureur(matin, p, 120), energie: 100 };
  const e = appliquer(e0, { type: "choisirEtape", itineraire: { id: "port", segments: [{ ...ferry, ville: "2A004" }] } }, contexte()).etat;
  const r = avancer(e, e.t + 2, contexte());
  assert.equal(r.etat.distanceM, e0.distanceM);
  assert.ok(r.etat.villesVisitees.includes("2A004"));
  assert.ok(r.evenements.some((x) => x.type === "arrivee"), JSON.stringify(r.evenements.map((x) => x.type)));
});
