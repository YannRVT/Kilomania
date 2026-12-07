// Profils Grimpeur, Baroudeur, Aventurier (phase 18) : badges par palier, jamais perdus ; plafond de 52 km/h.
import assert from "node:assert/strict";
import { test } from "node:test";
import { nomBadge, nouveauxBadges, paliersProfils } from "../moteur/badges.ts";
import { avancer, nouveauCoureur } from "../moteur/moteur.ts";
import { vitesse } from "../moteur/regles.ts";
import { contexte, p, T0 } from "./aides.ts";

test("un badge par palier de profil, sans pignons, et un nom lisible", () => {
  const e = nouveauCoureur(T0, p, 120);
  const cols = Object.fromEntries(Array.from({ length: 50 }, (_, k) => [`c${k}`, T0]));
  const merites = nouveauxBadges({ ...e, colsFranchis: cols, distanceM: 1_000_000 }, p).filter((b) => b.id.startsWith("profil:"));
  assert.deepEqual(merites.map((b) => b.id).sort(), ["profil:baroudeur:1", "profil:grimpeur:1", "profil:grimpeur:2"]);
  assert.ok(merites.every((b) => b.pignons === 0));
  assert.equal(nomBadge("profil:grimpeur:2", p), "Grimpeur argent");
});

test("invariant : un palier de profil ne se perd jamais (les compteurs ne font que croître)", () => {
  let e = nouveauCoureur(T0, p, 120);
  e = { ...e, colsFranchis: Object.fromEntries(Array.from({ length: 10 }, (_, k) => [`c${k}`, T0])), villesVisitees: Array.from({ length: 25 }, (_, k) => `v${k}`) };
  const avant = paliersProfils(e, p).map((x) => x.palier);
  for (let k = 0; k < 5; k++) {
    e = avancer(e, e.t + 24 * 60, contexte()).etat;
    paliersProfils(e, p).forEach((x, i) => assert.ok(x.palier >= avant[i]));
  }
  // Le badge reste une fois accordé, le palier aussi.
  assert.ok(e.badges?.["profil:grimpeur:1"] !== undefined && e.badges?.["profil:aventurier:1"] !== undefined);
});

test("invariant : la vitesse sur le plat ne dépasse jamais 52 km/h, profils compris", () => {
  const equipement = Object.fromEntries(Object.keys(p.equipement.emplacements).map((k) => [k, 3])) as never;
  for (const palierGrimpeur of [0, 1, 2, 3])
    for (const pente of [0, 0.4])
      for (const facteurMeteo of [1, p.meteo.ventFacteurMax]) {
        const v = vitesse({ niveau: p.xp.niveauMax, equipement, enForme: true, energie: 100, pente, facteurMeteo, obscurite: false, palierGrimpeur }, p);
        assert.ok(v <= 52 + 1e-9, `${v} km/h (grimpeur ${palierGrimpeur}, pente ${pente})`);
      }
});
