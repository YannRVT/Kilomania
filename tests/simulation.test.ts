import assert from "node:assert/strict";
import { test } from "node:test";
import type { Instantane } from "../moteur/types.ts";
import { PROFILS, simulerProfil } from "../simulateur/simulation.ts";
import { p } from "./aides.ts";

// Les invariants du PLAN (phase 1) vérifiés minute par minute sur 30 jours, pour les 4 profils.
for (const profil of PROFILS) {
  test(`invariants sur 30 jours : profil ${profil}`, () => {
    const minutesDeNuit = new Set<number>();
    let precedent: Instantane | null = null;
    const r = simulerProfil(profil, p, {
      graine: 3,
      jours: 30,
      observateur: (i) => {
        assert.ok(i.energie >= 0 && i.energie <= 100, `énergie ${i.energie} à ${i.t}`);
        assert.ok(i.estomac >= 0 && i.estomac <= p.estomac.capacite, `estomac ${i.estomac} à ${i.t}`);
        assert.ok(i.vitesseKmh <= (i.pente < 0 ? 55 : 52), `vitesse ${i.vitesseKmh} sur pente ${i.pente}`);
        if (i.statut === "nuit") {
          minutesDeNuit.add(i.t);
          if (precedent?.statut === "nuit") assert.equal(i.distanceM, precedent.distanceM, "aucun km la nuit");
        }
        if (i.statut === "pause" && precedent?.statut === "pause") assert.equal(i.distanceM, precedent.distanceM);
        precedent = i;
      },
    });

    // Le solde de pignons est toujours la somme des transactions.
    const somme = r.transactions.reduce((a, t) => a + t.montant, 0);
    assert.equal(r.etat.pignons, somme);
    for (const jour of r.jours) assert.ok(jour.solde >= 0);

    // Phase 6 : le niveau ne diminue jamais et reste dans 1..50 ; l'XP ne diminue jamais.
    for (let k = 1; k < r.jours.length; k++) assert.ok(r.jours[k].niveau >= r.jours[k - 1].niveau, `niveau du jour ${k + 1}`);
    for (const jour of r.jours) assert.ok(jour.niveau >= 1 && jour.niveau <= p.xp.niveauMax);
    const niveaux = r.evenements.filter((e) => e.type === "niveau").map((e) => (e.type === "niveau" ? e.niveau : 0));
    for (let k = 1; k < niveaux.length; k++) assert.ok(niveaux[k] > niveaux[k - 1]);

    // Pendant la nuit, le coureur ne mange pas.
    const repas = r.evenements.filter((e) => e.type === "manger");
    for (const e of repas) assert.ok(!minutesDeNuit.has(e.t), `repas pendant la nuit à ${e.t}`);

    // Ravito : ~120 % par 24 h en moyenne ; jamais plus que capacité + digestion sur 24 h glissantes.
    const borneGlissante = p.estomac.capacite + p.estomac.digestionParH * 24;
    for (const e of repas) {
      const fenetre = repas.filter((x) => x.t >= e.t && x.t < e.t + 1440);
      const total = fenetre.reduce((a, x) => a + (x.type === "manger" ? x.energie : 0), 0);
      assert.ok(total <= borneGlissante, `${total} % en 24 h`);
    }
    const parJour = repas.reduce((a, x) => a + (x.type === "manger" ? x.energie : 0), 0) / 30;
    assert.ok(parJour <= p.estomac.digestionParH * 24 + p.estomac.capacite / 30, `${parJour} % par jour`);

    // Une nuit dure au plus 8 h.
    let debut: number | null = null;
    for (const e of r.evenements) {
      if (e.type !== "statut") continue;
      if (e.vers === "nuit") debut = e.t;
      if (e.de === "nuit" && debut !== null) {
        assert.ok(e.t - debut <= p.nuit.dureeH * 60);
        debut = null;
      }
    }
  });
}

test("P1-C7 : le profil passif passe en fringale à 0 % et repart seul à 30 %", () => {
  const r = simulerProfil("passif", p, { graine: 1, jours: 3 });
  assert.ok(!r.evenements.some((e) => e.type === "manger"), "le passif ne mange jamais");
  const entrees = r.evenements.filter((e) => e.type === "statut" && e.vers === "fringale");
  const reprises = r.evenements.filter((e) => e.type === "statut" && e.de === "fringale" && e.vers === "roule");
  assert.ok(entrees.length >= 3 && reprises.length >= 3);
  for (const e of entrees) assert.equal(e.type === "statut" && e.energie, 0);
  for (const e of reprises) assert.ok(e.type === "statut" && Math.abs(e.energie - 30) < 0.2, `reprise à ${e.type === "statut" && e.energie}`);
});
