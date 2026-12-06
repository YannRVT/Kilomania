import assert from "node:assert/strict";
import { test } from "node:test";
import { appliquer, avancer, nouveauCoureur } from "../moteur/moteur.ts";
import { prevoir, programmer, regles, type Fait, type Regles } from "../serveur/notifications.ts";
import { contexte, longueEtape, p, T0 } from "./aides.ts";

// Règles sans nuit, journée = 1 440 minutes depuis 0.
const R: Regles = { p, off: new Set(), reveil: () => null, jour: (t) => Math.floor(t / 1440), heure: () => "10 h 00" };
const H = 60;
const sansNoms = { cols: new Map(), arrivees: new Map() };

/** Coureur réveillé à 7 h (heure locale), avec une longue étape devant lui. */
function coureurEnRoute() {
  const c = contexte();
  const e = avancer(nouveauCoureur(T0, p, p.simulation.decalageHoraireMin), T0 + 7 * H, c).etat;
  const a = appliquer(e, { type: "choisirEtape", itineraire: longueEtape(1, 150) }, c);
  assert.equal(a.refus, undefined);
  return { c, etat: a.etat };
}

test("agir : toujours envoyé, même après 6 fiertés dans la journée", () => {
  const faits: Fait[] = [
    ...Array.from({ length: 7 }, (_, i): Fait => ({ t: i * 2 * H, type: "col", niveau: "fierte", nom: `Col ${i}` })),
    { t: 15 * H, type: "fringale", niveau: "agir" },
  ];
  const envois = programmer(faits, [], R);
  assert.equal(envois.filter((e) => e.niveau === "fierte").length, p.notifications.fierteParJour, "plafond de fierté");
  assert.ok(envois.some((e) => e.type === "fringale"), "fringale hors plafond");
});

test("fierté : le plafond repart chaque jour local", () => {
  const faits = Array.from({ length: 8 }, (_, i): Fait => ({ t: 20 * H + i * 2 * H, type: "col", niveau: "fierte" }));
  const envois = programmer(faits, [], R);
  assert.equal(envois.length, 8, "2 le premier jour, 6 le lendemain");
});

test("anti-spam : pas deux envois du même type à moins d'1 h", () => {
  const envois = programmer(
    [
      { t: 0, type: "col", niveau: "fierte" },
      { t: 30, type: "col", niveau: "fierte" },
      { t: 30, type: "energie", niveau: "agir" },
      { t: 61, type: "col", niveau: "fierte" },
    ],
    [{ t: -10, type: "energie", niveau: "agir" }],
    R,
  );
  assert.deepEqual(
    envois.map((e) => [e.t, e.type]),
    [
      [0, "col"],
      [61, "col"],
    ],
  );
});

test("info : 3 cols mineurs et 2 villes donnent un seul résumé", () => {
  const faits: Fait[] = [
    { t: 0, type: "col", niveau: "info" },
    { t: 20, type: "ville", niveau: "info" },
    { t: 40, type: "col", niveau: "info" },
    { t: 60, type: "ville", niveau: "info" },
    { t: 80, type: "col", niveau: "info" },
  ];
  const envois = programmer(faits, [], R);
  assert.equal(envois.length, 1);
  assert.equal(envois[0].type, "resume");
  assert.equal(envois[0].t, p.notifications.resumeApresMin);
  assert.match(envois[0].texte, /^3 cols et 2 villes depuis 10 h 00$/);
});

test("nuit : rien pendant la nuit, un résumé au réveil", () => {
  const nuit: Regles = { ...R, reveil: (t) => (t >= 0 && t < 8 * H ? 8 * H : null) };
  const envois = programmer(
    [
      { t: 60, type: "col", niveau: "fierte", nom: "Col du Galibier" },
      { t: 120, type: "fringale", niveau: "agir" },
      { t: 9 * H, type: "energie", niveau: "agir" },
    ],
    [],
    nuit,
  );
  assert.ok(envois.every((e) => nuit.reveil(e.t) === null), "aucun envoi pendant la nuit");
  assert.equal(envois[0].type, "resume");
  assert.equal(envois[0].t, 8 * H);
  assert.equal(envois[0].titre, "Pendant ta nuit");
  assert.match(envois[0].texte, /Fringale/);
  assert.equal(envois[1].type, "energie");
});

test("types désactivés : jamais envoyés, ni seuls ni dans un résumé", () => {
  const envois = programmer(
    [
      { t: 0, type: "col", niveau: "fierte" },
      { t: 10, type: "col", niveau: "info" },
      { t: 20, type: "ville", niveau: "info" },
    ],
    [],
    { ...R, off: new Set(["col"]) },
  );
  assert.equal(envois.length, 1);
  assert.deepEqual(
    envois[0].faits.map((f) => f.type),
    ["ville"],
  );
});

test("prévision : énergie sous le seuil, puis fringale, au fil de la route", () => {
  const { c, etat } = coureurEnRoute();
  const faits = prevoir(etat, 12 * H, c, sansNoms);
  const energie = faits.find((f) => f.type === "energie");
  const fringale = faits.find((f) => f.type === "fringale");
  assert.ok(energie && fringale, "énergie basse et fringale prévues");
  assert.ok(energie.t < fringale.t);
  assert.equal(faits.filter((f) => f.type === "energie").length, 1, "une seule alerte par passage sous le seuil");
});

test("prévision : un gel avalé avant le seuil repousse l'alerte énergie basse", () => {
  const { c, etat } = coureurEnRoute();
  const avant = prevoir(etat, 12 * H, c, sansNoms).find((f) => f.type === "energie");
  assert.ok(avant, "alerte prévue sans repas");
  // Juste avant le seuil, le joueur avale un gel.
  const presque = { ...avancer(etat, avant.t - 5, c).etat, musette: { gel: 1, barre: 0 } };
  const mange = appliquer(presque, { type: "manger", aliment: "gel" }, c);
  assert.equal(mange.refus, undefined);
  const apres = prevoir(mange.etat, 12 * H, c, sansNoms).find((f) => f.type === "energie");
  assert.ok(!apres || apres.t > avant.t + H, `alerte repoussée (avant ${avant.t}, après ${apres?.t})`);
});

test("règles du joueur : la nuit suit son heure de coucher", () => {
  const e = nouveauCoureur(T0, p);
  const r = regles(p, e, []);
  // Minute de coucher locale du jour de T0, puis une heure après : dans la nuit.
  const debut = T0 - ((T0 + e.decalageHoraireMin) % 1440) + e.coucherMin - e.decalageHoraireMin;
  assert.equal(r.reveil(debut + 60), debut + p.nuit.dureeH * 60);
  assert.equal(r.reveil(debut - 60), null);
});
