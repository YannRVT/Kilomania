import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPLACEMENTS } from "../moteur/parametres.ts";
import { facteurPente, niveauPourXp, vitesse, vitessePlat, xpCumulee } from "../moteur/regles.ts";
import { p } from "./aides.ts";

const equipementMax = Object.fromEntries(
  EMPLACEMENTS.map((e) => [e, p.equipement.emplacements[e].prix.length]),
) as Record<(typeof EMPLACEMENTS)[number], number>;
const equipementVide = Object.fromEntries(EMPLACEMENTS.map((e) => [e, 0])) as typeof equipementMax;

test("vitesse sur le plat : 18 km/h au niveau 1, 22,5 au niveau 10, 42,5 au niveau 50", () => {
  assert.equal(vitessePlat(1, p), 18);
  assert.equal(vitessePlat(10, p), 22.5);
  assert.equal(vitessePlat(50, p), 42.5);
});

test("pente de 7 % : facteur ×0,54 ; descente de 6 % : ×1,24", () => {
  assert.equal(facteurPente(7, p).toFixed(2), "0.54");
  assert.equal(facteurPente(-6, p).toFixed(2), "1.24");
});

test("P1-C6 : niveau 50, équipé au maximum, en forme, vent de dos, sur le plat : jamais plus de 52 km/h", () => {
  const v = vitesse(
    {
      niveau: 50,
      equipement: equipementMax,
      enForme: true,
      energie: 100,
      pente: 0,
      facteurMeteo: p.meteo.ventFacteurMax,
      obscurite: false,
      palierGrimpeur: 3,
    },
    p,
  );
  assert.ok(v <= 52, `vitesse ${v}`);
  assert.ok(v > 42.5, "les bonus s'appliquent bien");
});

test("invariant : plafonds de vitesse 52 km/h (plat et montée) et 55 km/h (descente), quels que soient les bonus", () => {
  for (const niveau of [1, 25, 50])
    for (const equipement of [equipementVide, equipementMax])
      for (let pente = -20; pente <= 15; pente += 0.5)
        for (const facteurMeteo of [0.85, 1, 1.1, 2])
          for (const enForme of [false, true]) {
            const v = vitesse(
              { niveau, equipement, enForme, energie: 100, pente, facteurMeteo, obscurite: false, palierGrimpeur: 3 },
              p,
            );
            assert.ok(v <= (pente < 0 ? 55 : 52), `niveau ${niveau}, pente ${pente}, météo ${facteurMeteo} : ${v}`);
            assert.ok(v > 0);
          }
});

test("vitesse : ×0,92 sous 50 % d'énergie et ×0,80 sous 20 %", () => {
  const base = { niveau: 10, equipement: equipementVide, enForme: false, pente: 0, facteurMeteo: 1, obscurite: false, palierGrimpeur: 0 };
  assert.equal(vitesse({ ...base, energie: 80 }, p), 22.5);
  assert.equal(vitesse({ ...base, energie: 40 }, p), 22.5 * 0.92);
  assert.equal(vitesse({ ...base, energie: 10 }, p), 22.5 * 0.8);
});

test("niveaux : XP cumulée 100 × (L−1)^1,6, plafonnée au niveau 50", () => {
  assert.equal(Math.round(xpCumulee(5, p)), 919);
  assert.equal(Math.round(xpCumulee(10, p)), 3363);
  assert.equal(niveauPourXp(0, p), 1);
  assert.equal(niveauPourXp(100, p), 2);
  assert.equal(niveauPourXp(xpCumulee(10, p), p), 10);
  assert.equal(niveauPourXp(xpCumulee(10, p) - 1, p), 9);
  assert.equal(niveauPourXp(1e9, p), 50);
});
