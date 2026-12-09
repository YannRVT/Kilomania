// P23-C1 : ravito automatique 24 h → 300 pignons débités et date de fin.
// P23-C2 : ravito automatique avec des gels → le coureur mange seul avant la fringale.
// P23-C3 : ravito automatique sans aliment → fringale et notification « musette vide ».
// P23-C4 : stats avancées achetées → graphiques (km et D+ par jour) et historique détaillé ; plus débité ensuite.
// P23-C5 : export d'une étape → fichier GPX téléchargeable.
// P23-C6 : partage d'une étape → données du visuel (la feuille de partage du téléphone se contrôle sur iPhone).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { VueStats, VuePartage } from "../serveur/stats.ts";
import { action, distribuerJusqua, etapeComplete, iso, joueurAvecPush, modifierEtat, nouveauCompte, inscription, pseudoUnique, REIMS, serveurAvecPush, T0, VERSAILLES } from "./aides.ts";

const H = 3_600_000;
const { base, push } = await serveurAvecPush();

async function versReims(musette: { gel: number; barre: number }) {
  const { j, jeton } = await joueurAvecPush(base);
  await modifierEtat(j.id, (e) => ({ ...e, musette, pignons: 5_000 }));
  const a = await j.appel("POST", "/etapes/apercu", { ville: REIMS }, iso(T0));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  const v = await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(T0));
  assert.equal(v.statut, 200, JSON.stringify(v.corps));
  return { j, jeton };
}

test("P23-C1 : ravito automatique 24 h, 300 pignons débités et date de fin", async () => {
  const { j } = await versReims({ gel: 0, barre: 0 });
  const avant = (await j.appel("GET", "/etat", undefined, iso(T0))).corps;
  assert.equal(avant.ravitoAuto.jusqua, null);
  assert.equal(avant.ravitoAuto.prix24h, 300);
  const r = (await action(j, { type: "acheterRavitoAuto", duree: "24h" }, T0)).corps;
  assert.equal(r.coureur.pignons, avant.coureur.pignons - 300);
  assert.equal(Date.parse(r.ravitoAuto.jusqua), T0 + 24 * H);
  assert.equal((await j.appel("POST", "/actions", { type: "acheterRavitoAuto", duree: "48h" }, iso(T0))).statut, 400);
});

test("P23-C2 : avec des gels en stock, le coureur mange seul avant la fringale", async () => {
  const { j, jeton } = await versReims({ gel: 6, barre: 0 });
  await action(j, { type: "acheterRavitoAuto", duree: "24h" }, T0);
  const recus = await distribuerJusqua(j, push, jeton, T0, T0 + 6 * H, 15);
  const e = (await j.appel("GET", "/etat", undefined, iso(T0 + 6 * H))).corps;
  assert.ok(e.coureur.musette.gel < 6, `gels mangés seuls : ${e.coureur.musette.gel} restants`);
  assert.notEqual(e.coureur.statut, "fringale");
  assert.deepEqual(recus.filter((m) => m.data.type === "fringale" || m.data.type === "stock"), []);
});

test("P23-C3 : sans aliment, fringale et notification « musette vide »", async () => {
  const { j, jeton } = await versReims({ gel: 0, barre: 0 });
  await action(j, { type: "acheterRavitoAuto", duree: "24h" }, T0);
  const recus = await distribuerJusqua(j, push, jeton, T0, T0 + 10 * H, 10, "stock");
  const stock = recus.filter((m) => m.data.type === "stock");
  assert.equal(stock.length, 1, JSON.stringify(recus));
  assert.match(stock[0].title, /Musette vide/);
  assert.deepEqual(recus.filter((m) => m.data.type === "fringale"), [], "« musette vide » remplace « fringale »");
  assert.equal((await j.appel("GET", "/etat", undefined, iso(stock[0].recuA))).corps.coureur.statut, "fringale");
});

test("P23-C4, C5 : stats avancées achetées une fois, graphiques, historique et export GPX", async () => {
  const j = await nouveauCompte(base);
  assert.equal((await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(T0))).statut, 200);
  await modifierEtat(j.id, (e) => ({ ...e, pignons: 10_000 }));
  const { etape, t } = await etapeComplete(j, VERSAILLES, T0);

  const fermees = (await j.appel<VueStats>("GET", "/stats", undefined, iso(t))).corps;
  assert.equal(fermees.achete, false);
  assert.equal(fermees.prix, 4000);
  assert.equal(fermees.jours, null);
  assert.equal((await j.appel("GET", `/etapes/${etape.id}/gpx`, undefined, iso(t))).statut, 402, "export réservé aux stats avancées");

  const achat = (await action(j, { type: "acheterStats" }, t)).corps;
  assert.equal(achat.coureur.pignons, fermees.pignons - 4000);
  assert.equal(achat.statsAvancees, true);
  const s = (await j.appel<VueStats>("GET", "/stats", undefined, iso(t))).corps;
  assert.equal(s.achete, true);
  assert.equal(s.etapes?.length, 1);
  assert.equal(s.etapes?.[0].id, etape.id);
  assert.ok((s.etapes?.[0].dureeMin ?? 0) > 0);
  assert.ok(s.jours?.some((x) => x.km > 10), JSON.stringify(s.jours));
  const encore = await j.appel("POST", "/actions", { type: "acheterStats" }, iso(t));
  assert.equal(encore.statut, 409, "pas débité une seconde fois");
  assert.equal((await j.appel("GET", "/etat", undefined, iso(t))).corps.coureur.pignons, achat.coureur.pignons);

  const gpx = await j.appel<string>("GET", `/etapes/${etape.id}/gpx`, undefined, iso(t));
  assert.equal(gpx.statut, 200);
  assert.match(gpx.entetes.get("content-type") ?? "", /application\/gpx\+xml/);
  assert.match(gpx.entetes.get("content-disposition") ?? "", /attachment; filename=".+\.gpx"/);
  assert.match(gpx.corps, /^<\?xml/);
  assert.ok((gpx.corps.match(/<trkpt /g) ?? []).length > 10);
  assert.match(gpx.corps, /<ele>\d+/);
});

test("P23-C6 : partage d'une étape terminée, de quoi dessiner le visuel ; pas d'une étape en cours", async () => {
  const j = await nouveauCompte(base);
  assert.equal((await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(T0))).statut, 200);
  const { etape, t } = await etapeComplete(j, VERSAILLES, T0);
  const p = await j.appel<VuePartage>("GET", `/etapes/${etape.id}/partage`, undefined, iso(t));
  assert.equal(p.statut, 200, JSON.stringify(p.corps));
  assert.match(p.corps.arrivee, /Versailles/);
  assert.ok(p.corps.distanceM > 10_000);
  assert.ok(p.corps.profil.length > 10);
  assert.ok(p.corps.termineeLe);
  // L'étape d'un autre joueur n'est pas partageable.
  const autre = await nouveauCompte(base);
  assert.equal((await autre.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique() }), iso(T0))).statut, 200);
  assert.equal((await autre.appel("GET", `/etapes/${etape.id}/partage`, undefined, iso(t))).statut, 404);
});
