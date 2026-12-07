// P12-C1 : nouveau joueur : Champs-Élysées et vallée de Chevreuse mis en avant dans le choix d'étape.
// P12-C2 : jours 2 à 4 : proposition de Roubaix, Normandie et Morvan avec leurs distances.
// P12-C3 : ignorer la proposition : une autre étape reste libre ; une fois choisie, la direction donne un cap.
// P12-C4 : un nouveau jour : 3 défis quotidiens.
// P12-C5 : défi réussi : marqué réussi, pignons ajoutés.
// P12-C6 : défi non réussi à minuit : remplacé le lendemain.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { etapeComplete, inscription, iso, modifierEtat, nouveauCompte, pseudoUnique, T0 } from "./aides.ts";

const p = JSON.parse(readFileSync(new URL("../config/parametres.json", import.meta.url), "utf8"));
const JOUR = 24 * 3_600_000;
const CHEVREUSE = "78160";
const VERSAILLES = "78646";

type Mises = {
  jour: number;
  objectifs: { id: string; nom: string; distanceKm: number; destination: Record<string, string> }[];
  directions: { id: string; nom: string; distanceKm: number }[];
  direction: { id: string; distanceKm: number; atteinte: boolean; cap: string[] } | null;
};
type Defis = {
  debutant: boolean;
  renouvellement: string;
  liste: { intitule: string; difficulte: string; progres: number; cible: number; pignons: number; reussi: boolean }[];
};

async function joueur() {
  const j = await nouveauCompte();
  const cree = await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(T0));
  if (cree.statut !== 200) throw new Error(JSON.stringify(cree.corps));
  const villes = async (t: number) => {
    const r = await j.appel("GET", "/villes", undefined, iso(t));
    assert.equal(r.statut, 200, JSON.stringify(r.corps));
    return r.corps as { villes: { code: string }[]; misesEnAvant: Mises };
  };
  return { j, villes, cree: cree.corps as { defis: Defis } };
}

const scenario = joueur();

test("P12-C1 : un nouveau joueur voit les Champs-Élysées et la vallée de Chevreuse mis en avant", async () => {
  const { j, villes } = await scenario;
  const m = (await villes(T0)).misesEnAvant;
  assert.equal(m.jour, 1);
  assert.deepEqual(m.objectifs.map((o) => o.id), ["champs-elysees", "chevreuse"]);
  assert.ok(m.objectifs.every((o) => o.distanceKm > 0 && o.distanceKm < 40), JSON.stringify(m.objectifs));
  assert.deepEqual(m.directions, [], "pas encore de proposition de direction le jour 1");
  // Les Champs-Élysées sont à moins de la distance minimale d'une étape : l'objectif reste choisissable.
  const champs = m.objectifs.find((o) => o.id === "champs-elysees")!;
  const a = await j.appel("POST", "/etapes/apercu", champs.destination, iso(T0));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  assert.equal(a.corps.arrivee.nom, "Champs-Élysées");
  // Après la première semaine, plus d'objectifs mis en avant.
  const tard = await joueur();
  const huitieme = (await tard.villes(T0 + 7 * JOUR)).misesEnAvant;
  assert.equal(huitieme.jour, 8);
  assert.deepEqual(huitieme.objectifs, []);
});

test("P12-C2 : entre le jour 2 et le jour 4, Roubaix, Normandie et Morvan avec leurs distances", async () => {
  const { villes } = await scenario;
  for (const jour of [2, 4]) {
    const m = (await villes(T0 + (jour - 1) * JOUR)).misesEnAvant;
    assert.equal(m.jour, jour);
    assert.deepEqual(m.directions.map((d) => d.nom), ["Roubaix", "Normandie", "Morvan"]);
    assert.ok(m.directions.every((d) => d.distanceKm > 150 && d.distanceKm < 300), JSON.stringify(m.directions));
  }
  const tard = await joueur();
  assert.deepEqual((await tard.villes(T0 + 4 * JOUR)).misesEnAvant.directions, [], "plus de proposition le jour 5");
});

test("P12-C3 : ignorer la proposition laisse choisir librement ; une direction choisie donne un cap", async () => {
  const { j, villes } = await scenario;
  const t = T0 + 2 * JOUR;
  // Ignorer : une étape vers une autre ville est acceptée.
  const libre = await j.appel("POST", "/etapes/apercu", { ville: VERSAILLES }, iso(t));
  assert.equal(libre.statut, 200, JSON.stringify(libre.corps));
  // Choisir une direction : une seule fois, puis elle sert de cap au choix d'étape.
  const refus = await j.appel("POST", "/direction", { direction: "bretagne" }, iso(t));
  assert.equal(refus.statut, 400);
  const ok = await j.appel("POST", "/direction", { direction: "roubaix" }, iso(t));
  assert.equal(ok.statut, 200, JSON.stringify(ok.corps));
  const deux = await j.appel("POST", "/direction", { direction: "morvan" }, iso(t));
  assert.equal(deux.statut, 409);
  const v = await villes(t);
  const m = v.misesEnAvant;
  assert.deepEqual(m.directions, [], "la proposition disparaît une fois la direction choisie");
  assert.equal(m.direction?.id, "roubaix");
  assert.equal(m.direction?.atteinte, false);
  assert.ok(m.direction!.cap.length > 0 && m.direction!.cap.length <= p.premiereSemaine.capSuggestions, JSON.stringify(m.direction));
  const codes = new Set(v.villes.map((x) => x.code));
  assert.ok(m.direction!.cap.every((c) => codes.has(c)), "le cap ne propose que des villes de la liste");
  // Avec une direction choisie, le choix reste libre.
  const autre = await j.appel("POST", "/etapes/apercu", { ville: CHEVREUSE }, iso(t));
  assert.equal(autre.statut, 200, JSON.stringify(autre.corps));
  // Hors délai : un joueur du jour 1 ne peut pas encore choisir.
  const tot = await joueur();
  assert.equal((await tot.j.appel("POST", "/direction", { direction: "morvan" }, iso(T0))).statut, 409);
});

test("P12-C4 : un nouveau jour, 3 défis quotidiens adaptés au débutant", async () => {
  const { cree } = await scenario;
  const d = cree.defis;
  assert.equal(d.debutant, true);
  assert.deepEqual(d.liste.map((x) => x.difficulte), ["facile", "moyen", "dur"]);
  assert.deepEqual(d.liste.map((x) => x.pignons), [p.defis.pignons.facile, p.defis.pignons.moyen, p.defis.pignons.dur]);
  assert.ok(d.liste.every((x) => x.intitule && !x.reussi && x.progres === 0), JSON.stringify(d.liste));
  // Renouvellement au minuit local suivant (UTC+2 : 22 h UTC).
  assert.equal(d.renouvellement, "2027-04-06T22:00:00.000Z");
});

test("P12-C5 et P12-C6 : un défi réussi rapporte ses pignons ; à minuit les autres sont remplacés", async () => {
  const { j } = await joueur();
  // Défi facile rendu atteignable : 1 km aujourd'hui.
  await modifierEtat(j.id, (e) => ({ ...e, defis: { ...e.defis, liste: [{ type: "km", cible: 1, pignons: p.defis.pignons.facile, progres: 0, reussi: false }, ...e.defis.liste.slice(1)] } }));
  const etape = await etapeComplete(j, VERSAILLES, T0);
  const fin = Date.parse(etape.apres.maintenant);
  assert.ok(fin < Date.parse("2027-04-06T22:00:00Z"), "l'étape se termine avant minuit");
  const d = etape.apres.defis as Defis;
  assert.equal(d.liste[0].reussi, true, JSON.stringify(d.liste));
  assert.equal(d.liste[0].intitule, "Rouler 1 km aujourd'hui");
  const gain = (etape.apres.gains as { motif: string; montant: number; libelle: string }[]).find((g) => g.motif === "defi");
  assert.deepEqual(gain && [gain.montant, gain.libelle], [p.defis.pignons.facile, "Rouler 1 km aujourd'hui"]);

  // Le lendemain : 3 nouveaux défis, aucun réussi, compteurs à zéro.
  const lendemain = await j.appel("GET", "/etat", undefined, iso(Date.parse("2027-04-07T07:00:00Z")));
  const d2 = lendemain.corps.defis as Defis;
  assert.equal(d2.liste.length, 3);
  assert.ok(d2.liste.every((x) => !x.reussi && x.progres === 0), JSON.stringify(d2.liste));
  assert.equal(d2.renouvellement, "2027-04-07T22:00:00.000Z");
});
