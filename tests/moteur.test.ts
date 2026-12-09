import assert from "node:assert/strict";
import { test } from "node:test";
import { generateur } from "../moteur/alea.ts";
import { appliquer, avancer, chronologie, nouveauCoureur, jouer } from "../moteur/moteur.ts";
import type { EtatCoureur } from "../moteur/types.ts";
import { contexte, longueEtape, p, T0 } from "./aides.ts";

const ctx = contexte();

/** Coureur réveillé à 7 h (heure locale), avec une longue étape devant lui. */
function coureurEnRoute(): EtatCoureur {
  const e = nouveauCoureur(T0, p, p.simulation.decalageHoraireMin);
  const r = avancer(e, T0 + 7 * 60, ctx);
  const a = appliquer(r.etat, { type: "choisirEtape", itineraire: longueEtape() }, ctx);
  assert.equal(a.refus, undefined);
  return a.etat;
}

test("déterminisme : même état de départ et même graine donnent la même chronologie", () => {
  const e = coureurEnRoute();
  const a = avancer(e, e.t + 20 * 60, contexte(1));
  const b = avancer(e, e.t + 20 * 60, contexte(1));
  assert.deepEqual(a, b);
});

test("découpage : avancer de t0 à t2 = avancer de t0 à t1 puis de t1 à t2", () => {
  const e = coureurEnRoute();
  const t2 = e.t + 30 * 60; // traverse fringale, reprise, nuit et réveil
  const direct = avancer(e, t2, ctx);
  const rng = generateur(42);
  for (let essai = 0; essai < 5; essai++) {
    let etat = e;
    const evenements = [];
    const transactions = [];
    let t = e.t;
    while (t < t2) {
      t = Math.min(t2, t + 1 + Math.floor(rng() * 180));
      const r = avancer(etat, t, ctx);
      etat = r.etat;
      evenements.push(...r.evenements);
      transactions.push(...r.transactions);
    }
    assert.deepEqual(etat, direct.etat);
    assert.deepEqual(evenements, direct.evenements);
    assert.deepEqual(transactions, direct.transactions);
  }
});

test("avancer ne modifie pas l'état reçu", () => {
  const e = coureurEnRoute();
  const copie = structuredClone(e);
  avancer(e, e.t + 120, ctx);
  assert.deepEqual(e, copie);
});

test("fringale à 0 %, arrêt sur place, reprise seule à 30 %", () => {
  const e = coureurEnRoute();
  let derniereDistance = 0;
  let enFringale = false;
  const r = avancer(e, e.t + 14 * 60, {
    ...ctx,
    observateur: (i) => {
      if (i.statut === "fringale") {
        if (enFringale) assert.equal(i.distanceM, derniereDistance, "le coureur ne bouge pas en fringale");
        enFringale = true;
      } else enFringale = false;
      derniereDistance = i.distanceM;
    },
  });
  const debut = r.evenements.find((x) => x.type === "statut" && x.vers === "fringale");
  const fin = r.evenements.find((x) => x.type === "statut" && x.de === "fringale" && x.vers === "roule");
  assert.ok(debut && debut.type === "statut");
  assert.equal(debut.energie, 0);
  assert.ok(fin && fin.type === "statut");
  assert.ok(fin.energie >= 30 - 1e-9 && fin.energie < 30.2, `reprise à ${fin.energie}`);
  // 30 % à 5 %/h : six heures de fringale.
  assert.equal(fin.t - debut.t, 6 * 60);
});

test("gel : +25 % d'énergie et +25 points d'estomac ; relance immédiate pendant une fringale", () => {
  let e = coureurEnRoute();
  e = { ...e, pignons: 1000 };
  const avantFringale = avancer(e, e.t + 14 * 60, ctx);
  const tFringale = avantFringale.evenements.find((x) => x.type === "statut" && x.vers === "fringale")!.t;
  let r = jouer(e, tFringale + 30, { type: "acheterRavito", aliment: "gel", quantite: 2 }, ctx);
  assert.equal(r.etat.statut, "fringale");
  assert.equal(r.etat.pignons, 1000 + sommeTx(r.transactions));
  const energie = r.etat.energie;
  r = appliquer(r.etat, { type: "manger", aliment: "gel" }, ctx);
  assert.equal(r.etat.energie, energie + 25);
  assert.equal(r.etat.estomac, 25);
  assert.equal(r.etat.statut, "roule");
  assert.equal(r.etat.musette.gel, 1);
});

test("estomac plein : refus avec temps d'attente, aliment non retiré du stock", () => {
  let e = { ...coureurEnRoute(), musette: { gel: 3, barre: 0 }, energie: 20 };
  e = appliquer(e, { type: "manger", aliment: "gel" }, ctx).etat;
  e = appliquer(e, { type: "manger", aliment: "gel" }, ctx).etat;
  const r = appliquer(e, { type: "manger", aliment: "gel" }, ctx);
  assert.equal(r.refus?.code, "estomac");
  assert.equal(r.refus?.attenteMin, 300); // 25 points à 5 points/h
  assert.equal(r.etat.musette.gel, 1);
});

test("barre : +15 % diffusés en 2 h", () => {
  const e = { ...coureurEnRoute(), musette: { gel: 0, barre: 1 }, pause: true, energie: 50 };
  const mange = appliquer(e, { type: "manger", aliment: "barre" }, ctx).etat;
  assert.equal(mange.energie, 50);
  const apres = avancer(mange, mange.t + 120, ctx).etat;
  // +15 de barre et +10 de récupération en pause (5 %/h)
  assert.ok(Math.abs(apres.energie - 75) < 1e-6, `${apres.energie}`);
  assert.equal(apres.barres.length, 0);
});

test("nuit : ni km ni repas pendant la nuit, durée de 8 h au plus, réveil à 100 % avec la forme", () => {
  const e = { ...coureurEnRoute(), musette: { gel: 1, barre: 0 } };
  const veille = avancer(e, T0 + 23 * 60 - 1, ctx).etat; // 22 h 59 heure locale
  let distanceNuit: number | null = null;
  const r = avancer(veille, T0 + 31 * 60 + 1, {
    ...ctx,
    observateur: (i) => {
      if (i.statut === "nuit") {
        distanceNuit ??= i.distanceM;
        assert.equal(i.distanceM, distanceNuit, "aucun km pendant la nuit");
      }
    },
  });
  const debut = r.evenements.find((x) => x.type === "statut" && x.vers === "nuit")!;
  const fin = r.evenements.find((x) => x.type === "statut" && x.de === "nuit")!;
  assert.ok(fin.t - debut.t <= 8 * 60);
  assert.ok(r.evenements.some((x) => x.type === "forme"));
  const pendant = avancer(veille, T0 + 26 * 60, ctx).etat;
  assert.equal(pendant.statut, "nuit");
  assert.equal(appliquer(pendant, { type: "manger", aliment: "gel" }, ctx).refus?.code, "nuit");
  const reveil = avancer(veille, T0 + 31 * 60, ctx).etat;
  assert.equal(reveil.energie, 100);
});

test("réveil anticipé après 5 h : pas de bonus de forme", () => {
  const e = coureurEnRoute();
  const nuit = avancer(e, T0 + 28 * 60, ctx); // 4 h du matin, 5 h de nuit
  const r = appliquer(nuit.etat, { type: "reveiller" }, ctx);
  assert.notEqual(r.etat.statut, "nuit");
  assert.ok(!r.evenements.some((x) => x.type === "forme"));
  // le coureur ne se rendort pas dans la même fenêtre de nuit
  assert.notEqual(avancer(r.etat, r.etat.t + 60, ctx).etat.statut, "nuit");
});

test("achat sans assez de pignons : refus avec le nombre de pignons manquants", () => {
  const e = { ...coureurEnRoute(), pignons: 150 };
  const r = appliquer(e, { type: "acheterRavito", aliment: "gel", quantite: 1 }, ctx);
  assert.equal(r.refus?.manque, 50);
  assert.equal(r.etat.pignons, 150);
});

test("anti-farm : plus de pignons de D+ au-delà de 3 montées du même col dans la journée", () => {
  const etape = longueEtape(1, 300);
  const debutCol = etape.segments.findIndex((s) => s.col);
  assert.ok(debutCol >= 0, "l'étape de test contient un col");
  const id = etape.segments[debutCol].col!.id;
  const montee = etape.segments.filter((s, i) => i >= debutCol && s.col?.id === id);
  const plat = { ...montee[0], pente: 0, col: undefined, sommet: undefined };
  const boucle = {
    id: "boucle",
    segments: [...montee, plat, ...montee, plat, ...montee, plat, ...montee].map((s) => ({ ...s, ville: undefined })),
  };
  let e = nouveauCoureur(T0 + 7 * 60, p, p.simulation.decalageHoraireMin);
  e = { ...e, energie: 100, niveau: 50, xp: 1e6 };
  // quatre montées enchaînées (sans descente : on ne regarde que le D+ payé)
  e = appliquer(e, { type: "choisirEtape", itineraire: boucle }, ctx).etat;
  let r = avancer(e, e.t + 14 * 60, { ...ctx, meteo: () => ({ ventKmh: 0, ventVersDeg: 0, pluie: false, temperatureC: 15 }) });
  const montees = r.evenements.filter((x) => x.type === "col").length;
  assert.equal(montees, 4);
  const dplusPaye = sommeTx(r.transactions.filter((t) => t.motif === "dplus"));
  const dplusUneMontee = montee.reduce((a, s) => a + (s.longueurM * s.pente) / 100, 0);
  const attendu = ((3 * dplusUneMontee) / 100) * p.pignons.par100mDplus;
  assert.ok(Math.abs(dplusPaye - attendu) <= 1, `${dplusPaye} vs ${attendu}`);
  // col : plein tarif au premier passage, 25 % ensuite
  const cols = r.transactions.filter((t) => t.motif === "col").map((t) => t.montant);
  const plein = p.pignons.cols[montee[0].col!.categorie];
  assert.deepEqual(cols, [plein, ...Array(3).fill(Math.round(plein * 0.25))]);
});

function sommeTx(tx: { montant: number }[]) {
  return tx.reduce((a, t) => a + t.montant, 0);
}

test("changement d'itinéraire : un toutes les 10 minutes, étape et file changées ensemble", () => {
  const e = coureurEnRoute();
  const avecFile = appliquer(e, { type: "mettreEnFile", itineraire: longueEtape(2, 20) }, ctx).etat;
  const r1 = appliquer(avecFile, { type: "choisirEtape", itineraire: longueEtape(3, 20), file: [] }, ctx);
  assert.equal(r1.refus, undefined);
  assert.equal(r1.etat.file.length, 0);
  const r2 = appliquer(avancer(r1.etat, r1.etat.t + 4, ctx).etat, { type: "choisirEtape", itineraire: longueEtape(4, 20) }, ctx);
  assert.equal(r2.refus?.code, "changement");
  assert.equal(r2.refus?.attenteMin, 6);
});

test("ravito automatique : passe toutes les 2 h, mais relance une fringale au gel tout de suite", () => {
  const e = { ...coureurEnRoute(), musette: { gel: 20, barre: 20 }, ravitoAutoJusqua: T0 + 3 * 1440 };
  const r = avancer(e, T0 + 23 * 60, ctx);
  const passages = [...new Set(r.evenements.filter((x) => x.type === "manger" && x.auto && x.aliment === "barre").map((x) => x.t))];
  assert.ok(passages.length >= 2, "plusieurs passages dans la journée");
  for (let i = 1; i < passages.length; i++) assert.ok(passages[i] - passages[i - 1] >= p.options.ravitoAutoIntervalleMin);
  for (const f of r.evenements.filter((x) => x.type === "statut" && x.vers === "fringale")) {
    const gel = r.evenements.find((x) => x.type === "manger" && x.aliment === "gel" && x.t >= f.t);
    assert.ok(gel && gel.t - f.t <= 1, "gel dans la minute qui suit la fringale");
  }
});

test("chronologie : chaque point donne la distance de l'état daté de son instant (avancer jusqu'à t)", () => {
  const e = coureurEnRoute();
  const points = chronologie(e, 3 * 60, ctx, 5);
  assert.equal(points.length, 36);
  for (const pt of [points[0], points[11], points.at(-1)!]) {
    assert.equal((pt.t - e.t) % 5, 0);
    assert.equal(pt.distanceM, avancer(e, pt.t, ctx).etat.distanceM, `t = ${pt.t - e.t} min`);
  }
});

test("coucher : un changement par jour local, appliqué à partir de la nuit suivante", () => {
  const e = coureurEnRoute(); // 7 h locale
  const r = appliquer(e, { type: "reglerCoucher", minutes: 21 * 60 }, ctx);
  assert.equal(r.refus, undefined);
  assert.equal(r.etat.coucherMin, 23 * 60, "la nuit qui vient garde l'ancien réglage");
  assert.equal(r.etat.coucherEnAttente, 21 * 60);
  const second = appliquer(r.etat, { type: "reglerCoucher", minutes: 22 * 60 }, ctx);
  assert.equal(second.refus?.code, "coucher_du_jour");
  assert.equal(second.refus?.attenteMin, 17 * 60, "jusqu'à minuit locale");
  assert.equal(second.etat.coucherEnAttente, 21 * 60);
  // Le lendemain (après minuit), un nouveau réglage passe.
  const lendemain = avancer(r.etat, e.t + 18 * 60, ctx).etat;
  assert.equal(appliquer(lendemain, { type: "reglerCoucher", minutes: 22 * 60 }, ctx).refus, undefined);
  for (const minutes of [19 * 60, 3 * 60, 20.5 * 60 + 0.5, -1, 1440])
    assert.equal(appliquer(e, { type: "reglerCoucher", minutes }, ctx).refus?.code, "coucher", `${minutes}`);
});

test("fuseau : un changement par jour ; la nuit en cours ne s'allonge pas au-delà de 8 h", () => {
  const e = coureurEnRoute();
  const nuit = avancer(e, T0 + 26 * 60, ctx).etat; // en pleine nuit
  assert.equal(nuit.statut, "nuit");
  const fin = nuit.finNuitPrevue!;
  const r = appliquer(nuit, { type: "reglerFuseau", decalageMin: nuit.decalageHoraireMin - 6 * 60 }, ctx);
  assert.equal(r.refus, undefined);
  assert.equal(r.etat.finNuitPrevue, fin);
  const apres = avancer(r.etat, fin + 1, ctx);
  const debut = apres.evenements.find((x) => x.type === "statut" && x.de === "nuit");
  assert.ok(debut && debut.t <= fin, "réveil à l'heure prévue");
  assert.equal(appliquer(r.etat, { type: "reglerFuseau", decalageMin: 0 }, ctx).refus?.code, "fuseau_du_jour");
  assert.equal(appliquer(r.etat, { type: "reglerFuseau", decalageMin: r.etat.decalageHoraireMin }, ctx).refus, undefined, "même fuseau : rien à faire");
});

test("cosmétiques : achetés une fois, débités au journal, sans aucun effet sur la course (invariant P22)", () => {
  const e = { ...coureurEnRoute(), pignons: 100_000 };
  let avec = e;
  for (const c of p.cosmetiques) {
    const r = appliquer(avec, { type: "acheterCosmetique", id: c.id }, ctx);
    assert.equal(r.refus, undefined, c.id);
    assert.deepEqual(r.transactions, [{ t: avec.t, motif: "cosmetique", montant: -c.prix, detail: c.id }]);
    avec = r.etat;
  }
  assert.equal(appliquer(avec, { type: "acheterCosmetique", id: p.cosmetiques[0].id }, ctx).refus?.code, "possede");
  assert.equal(appliquer(avec, { type: "acheterCosmetique", id: "inconnu" }, ctx).refus?.code, "inconnu");
  // Même course sur 30 heures (vitesse, énergie, fringale, nuit), au solde de pignons près.
  const sans = avancer({ ...e, pignons: avec.pignons }, e.t + 30 * 60, ctx);
  const avecCos = avancer(avec, e.t + 30 * 60, ctx);
  assert.deepEqual(avecCos.evenements, sans.evenements);
  assert.deepEqual({ ...avecCos.etat, cosmetiques: undefined }, { ...sans.etat, cosmetiques: undefined });
  assert.deepEqual(chronologie(avec, 60, ctx), chronologie({ ...e, pignons: avec.pignons }, 60, ctx));
});

test("ravito automatique avec des gels seulement : le coureur mange avant la fringale (P23-C2)", () => {
  const e = { ...coureurEnRoute(), musette: { gel: 10, barre: 0 }, ravitoAutoJusqua: T0 + 3 * 1440 };
  const r = avancer(e, e.t + 8 * 60, ctx);
  const gel = r.evenements.find((x) => x.type === "manger" && x.auto && x.aliment === "gel");
  const fringale = r.evenements.find((x) => x.type === "statut" && x.vers === "fringale");
  assert.ok(gel, "un gel mangé seul");
  assert.ok(!fringale || gel.t < fringale.t, "avant la première fringale");
  assert.ok(!r.evenements.some((x) => x.type === "stockVide"), "pas de stock vide avec des gels");
});

test("ravito automatique sans aliment : fringale et événement « stock vide » ; sans ravito auto, pas d'événement (P23-C3)", () => {
  const vide = { ...coureurEnRoute(), musette: { gel: 0, barre: 0 } };
  const avec = avancer({ ...vide, ravitoAutoJusqua: T0 + 3 * 1440 }, vide.t + 10 * 60, ctx).evenements;
  const fringale = avec.find((x) => x.type === "statut" && x.vers === "fringale");
  assert.ok(fringale && avec.some((x) => x.type === "stockVide" && x.t === fringale.t));
  assert.ok(!avancer(vide, vide.t + 10 * 60, ctx).evenements.some((x) => x.type === "stockVide"));
});

test("ravito automatique : l'estomac ne dépasse jamais sa capacité (invariant P23)", () => {
  for (const musette of [{ gel: 20, barre: 0 }, { gel: 0, barre: 20 }, { gel: 20, barre: 20 }]) {
    let max = 0;
    const e = { ...coureurEnRoute(), musette, ravitoAutoJusqua: T0 + 3 * 1440 };
    avancer(e, e.t + 2 * 1440, { ...ctx, observateur: (i) => void (max = Math.max(max, i.estomac)) });
    assert.ok(max <= p.estomac.capacite + 1e-9, `${JSON.stringify(musette)} : ${max}`);
  }
});

test("stats avancées : achetées une fois, définitives", () => {
  const e = { ...coureurEnRoute(), pignons: 10_000 };
  const r = appliquer(e, { type: "acheterStats" }, ctx);
  assert.equal(r.etat.pignons, 10_000 - p.options.statsAvanceesPrix);
  assert.equal(r.etat.statsAvancees, true);
  assert.equal(appliquer(r.etat, { type: "acheterStats" }, ctx).refus?.code, "possede");
});
