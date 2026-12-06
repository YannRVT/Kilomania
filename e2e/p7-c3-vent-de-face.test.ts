// P7-C3 : un coureur roule vent de face, le joueur voit une vitesse plus faible qu'au même endroit sans vent.
// Deux serveurs de test identiques, à la météo forcée : l'un sans vent, l'autre avec 30 km/h de vent de face
// sur Paris → Reims (route vers l'est-nord-est : le vent souffle vers l'ouest-sud-ouest).
import assert from "node:assert/strict";
import { test } from "node:test";
import { demarrerServeur, iso, joueurAvecApercu, REIMS, T0 } from "./aides.ts";

const SANS_FRONTS = ["meteo.frontsParCelluleParJour=[0,0]", "meteo.ventDominantEcartDeg=0"];

async function vitesseMoyenneSurUneHeure(base: string) {
  const { j, apercu } = await joueurAvecApercu(REIMS, T0, base);
  assert.equal(apercu.statut, 200, JSON.stringify(apercu.corps));
  const v = await j.appel("POST", `/etapes/${apercu.corps.id}/valider`, undefined, iso(T0));
  assert.equal(v.statut, 200, JSON.stringify(v.corps));
  const e = (await j.appel("GET", "/etat", undefined, iso(T0 + 3_600_000))).corps;
  return { kmh: e.etape.parcouruM / 1000, meteo: e.coureur.meteo };
}

test("P7-C3 : vent de face, le coureur va moins vite qu'au même endroit sans vent", async () => {
  const [calme, face] = await Promise.all([
    demarrerServeur(undefined, [...SANS_FRONTS, "meteo.ventDominantKmh=[0,0]"]),
    demarrerServeur(undefined, [...SANS_FRONTS, "meteo.ventDominantKmh=[30,30]", "meteo.ventDominantVersDeg=245"]),
  ]);
  const [sans, avec] = await Promise.all([vitesseMoyenneSurUneHeure(calme), vitesseMoyenneSurUneHeure(face)]);
  assert.equal(sans.meteo.ventKmh, 0);
  assert.equal(avec.meteo.ventKmh, 30);
  assert.ok(avec.kmh < sans.kmh * 0.95, `vent de face ${avec.kmh.toFixed(1)} km/h, sans vent ${sans.kmh.toFixed(1)} km/h`);
});
