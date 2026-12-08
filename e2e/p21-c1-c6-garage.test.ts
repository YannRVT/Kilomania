// P21-C1 … C6 : le Garage. Emplacements verrouillés jusqu'à leur niveau, achat et effet sur la vitesse,
// bonus restant avant le plafond (+5 % de vitesse, −5 % de consommation), éclairage de nuit.
import assert from "node:assert/strict";
import { test } from "node:test";
import p from "../config/parametres.json" with { type: "json" };
import { xpCumulee } from "../moteur/regles.ts";
import type { VueGarage } from "../serveur/garage.ts";
import { action, coureurEnRoute, heureParis, iso, jusqua, modifierEtat, T0, type Joueur } from "./aides.ts";

const garage = async (j: Joueur, t: number) => {
  const r = await j.appel("GET", "/garage", undefined, iso(t));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  return r.corps as VueGarage;
};
const objet = (g: VueGarage, em: string) => g.objets.find((o) => o.emplacement === em)!;
const acheter = (j: Joueur, emplacement: string, t: number) => action(j, { type: "acheterEquipement", emplacement }, t);

test("P21-C1 : niveau 1, le vélo est disponible, les autres emplacements verrouillés avec leur niveau", async () => {
  const j = await coureurEnRoute();
  const g = await garage(j, T0);
  assert.equal(g.niveauCoureur, 1);
  assert.deepEqual(
    g.objets.map((o) => [o.emplacement, o.verrouille, o.niveauRequis]),
    [
      ["velo", false, 1],
      ["roues", true, 10],
      ["casque", true, 10],
      ["chaussures", true, 20],
      ["eclairage", true, 5],
      ["bidon", true, 20],
    ],
  );
  assert.equal(objet(g, "velo").prixSuivant, 1500);
  // Emplacement verrouillé : l'achat est refusé, rien n'est débité.
  const refus = await acheter(j, "roues", T0);
  assert.equal(refus.statut, 409);
  assert.match(refus.corps.message, /niveau 10/);
  assert.equal((await garage(j, T0)).pignons, g.pignons);
});

test("P21-C2, C3 : vélo niveau 1 pour 1 500 pignons, vitesse augmentée, bonus apporté et restant", async () => {
  const j = await coureurEnRoute();
  await modifierEtat(j.id, (e) => ({ ...e, pignons: 2000 }));
  const avant = (await j.appel("GET", "/etat", undefined, iso(T0))).corps;
  const r = await acheter(j, "velo", T0);
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.coureur.pignons, 500);
  // Même instant, même endroit : seul le vélo change (+1 %).
  const ratio = r.corps.coureur.vitesseKmh / avant.coureur.vitesseKmh;
  assert.ok(ratio > 1.002 && ratio < 1.02, `${avant.coureur.vitesseKmh} → ${r.corps.coureur.vitesseKmh} km/h`);

  const g = await garage(j, T0);
  const velo = objet(g, "velo");
  assert.equal(velo.niveau, 1);
  assert.equal(velo.effet, "+1 % de vitesse");
  assert.equal(velo.effetSuivant, "+2 % de vitesse");
  assert.equal(velo.prixSuivant, 5000);
  assert.deepEqual(g.bonus.vitessePlat, { pct: 1, plafondPct: 5, restantPct: 4 });
  assert.deepEqual(g.bonus.conso, { pct: 0, plafondPct: 5, restantPct: 5 });

  // Pas assez de pignons pour le niveau 2 : refus avec le montant manquant.
  const manque = await acheter(j, "velo", T0);
  assert.equal(manque.statut, 402);
  assert.equal(manque.corps.manque, 4500);
});

test("P21-C4 et invariant : au plafond, un objet de plus ne dépasse pas +5 % de vitesse ni −5 % de consommation", async () => {
  const j = await coureurEnRoute();
  await modifierEtat(j.id, (e) => ({ ...e, niveau: 20, xp: xpCumulee(20, p), pignons: 1_000_000 }));
  // Vélo 3 (+3 %) et roues 3 (+2 % sur le plat) : plafond de vitesse sur le plat atteint.
  for (const em of ["velo", "velo", "velo", "roues", "roues", "roues"]) assert.equal((await acheter(j, em, T0)).statut, 200);
  const plafond = await garage(j, T0);
  assert.deepEqual(plafond.bonus.vitessePlat, { pct: 5, plafondPct: 5, restantPct: 0 });
  const vPlafond = (await j.appel("GET", "/etat", undefined, iso(T0))).corps.coureur.vitesseKmh;

  // Chaussures 3 (+6 % en montée) : la montée reste plafonnée à +5 %, le plat ne bouge pas.
  for (const em of ["chaussures", "chaussures", "chaussures"]) assert.equal((await acheter(j, em, T0)).statut, 200);
  // Casque 3 (−3 %) et bidon 3 (−2 %) : consommation plafonnée à −5 %.
  for (const em of ["casque", "casque", "casque", "bidon", "bidon", "bidon"]) assert.equal((await acheter(j, em, T0)).statut, 200);
  const g = await garage(j, T0);
  assert.deepEqual(g.bonus.vitessePlat, { pct: 5, plafondPct: 5, restantPct: 0 });
  assert.deepEqual(g.bonus.vitesseMontee, { pct: 5, plafondPct: 5, restantPct: 0 });
  assert.deepEqual(g.bonus.conso, { pct: 5, plafondPct: 5, restantPct: 0 });
  assert.equal(objet(g, "chaussures").effet, "+6 % de vitesse en montée");
  const vApres = (await j.appel("GET", "/etat", undefined, iso(T0))).corps.coureur.vitesseKmh;
  assert.ok(Math.abs(vApres - vPlafond) <= 0.1, `au-delà du plafond : ${vPlafond} → ${vApres} km/h`);

  // Niveau maximal : plus rien à acheter.
  assert.equal(objet(g, "velo").prixSuivant, null);
  const max = await acheter(j, "velo", T0);
  assert.equal(max.statut, 409);
});

test("P21-C5 : avant le lever du jour, sans éclairage vitesse réduite ; avec éclairage, vitesse normale", async () => {
  // Coureur réveillé à 5 h 30, heure de Paris : il fait nuit jusqu'à 7 h.
  const t = heureParis(5, 30, 1);
  const j = await coureurEnRoute();
  await modifierEtat(j.id, (e) => ({ ...e, niveau: 5, xp: xpCumulee(5, p), pignons: 5000 }));
  const nuit = (await j.appel("GET", "/etat", undefined, iso(t))).corps;
  if (nuit.coureur.statut === "nuit") assert.equal((await action(j, { type: "reveiller" }, t)).statut, 200);
  const sans = (await j.appel("GET", "/etat", undefined, iso(t))).corps;
  assert.equal(sans.coureur.statut, "roule", JSON.stringify(sans.coureur));

  const avec = await acheter(j, "eclairage", t);
  assert.equal(avec.statut, 200, JSON.stringify(avec.corps));
  // Facteur d'obscurité 0,9 : l'éclairage rend environ 11 % de vitesse, au même instant et au même endroit.
  const ratio = avec.corps.coureur.vitesseKmh / sans.coureur.vitesseKmh;
  assert.ok(ratio > 1.08 && ratio < 1.14, `${sans.coureur.vitesseKmh} → ${avec.corps.coureur.vitesseKmh} km/h`);

  // De jour, l'éclairage ne change rien : même vitesse qu'un coureur sans éclairage.
  const jour = heureParis(12, 0, 1);
  const temoin = await coureurEnRoute();
  await modifierEtat(temoin.id, (e) => ({ ...e, niveau: 5, xp: xpCumulee(5, p), pignons: 5000 }));
  const vSans = (await temoin.appel("GET", "/etat", undefined, iso(jour))).corps.coureur.vitesseKmh;
  const vAvec = (await acheter(temoin, "eclairage", jour)).corps.coureur.vitesseKmh;
  assert.equal(vAvec, vSans);
});

test("P21-C6 : au niveau 5 l'éclairage se déverrouille ; au niveau 10, les roues et le casque", async () => {
  const j = await coureurEnRoute();
  // Juste sous le niveau 5 : il suffit de rouler un peu pour l'atteindre.
  await modifierEtat(j.id, (e) => ({ ...e, niveau: 4, xp: xpCumulee(5, p) - 1 }));
  assert.equal(objet(await garage(j, T0), "eclairage").verrouille, true);
  const n5 = await jusqua(j, T0, (e) => e.progression.niveau === 5, 5);
  const g5 = await garage(j, n5.t);
  assert.equal(objet(g5, "eclairage").verrouille, false);
  assert.equal(objet(g5, "roues").verrouille, true);

  await modifierEtat(j.id, (e) => ({ ...e, niveau: 9, xp: xpCumulee(10, p) - 1 }));
  const n10 = await jusqua(j, n5.t, (e) => e.progression.niveau === 10, 5);
  const g10 = await garage(j, n10.t);
  assert.deepEqual(
    g10.objets.filter((o) => !o.verrouille).map((o) => o.emplacement),
    ["velo", "roues", "casque", "eclairage"],
  );
});
