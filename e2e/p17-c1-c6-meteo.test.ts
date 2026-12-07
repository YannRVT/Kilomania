// P17-C1 : le calque météo montre le vent et la pluie, jusqu'à 48 h.
// P17-C2 : à +12 h, une fourchette (« vent de 15 à 30 km/h »).
// P17-C3 : à +36 h, une simple tendance.
// P17-C4 : en faisant défiler le temps, les fronts se déplacent.
// P17-C5 : une tempête prévue sur l'itinéraire : alerte sur la carte et notification « il faut agir ».
// P17-C6 : la météo constatée est dans la fourchette annoncée.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { VueCalqueMeteo } from "../serveur/calque-meteo.ts";
import { distribuerJusqua, inscription, iso, joueurAvecPush, nouveauCompte, pseudoUnique, serveurAvecPush, T0, VERSAILLES, type Joueur } from "./aides.ts";

const H = 3_600_000;
const FRANCE = "-5,42,8.5,51.5";

async function joueur(): Promise<Joueur> {
  const j = await nouveauCompte();
  const r = await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique() }), iso(T0));
  if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
  return j;
}

const calque = async (j: Joueur, h: number, t = T0, zone = FRANCE) => {
  const r = await j.appel<VueCalqueMeteo>("GET", `/meteo?zone=${zone}&h=${h}`, undefined, iso(t));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  return r.corps;
};

test("P17-C1 à C4 et C6 : calque à 48 h, exact puis fourchette puis tendance, fronts qui bougent, constaté dans la fourchette", async () => {
  const j = await joueur();
  // C1 : vent et pluie sur toute la zone, jusqu'à 48 h, pas au-delà.
  const maintenant = await calque(j, 0);
  assert.equal(maintenant.precision, "exacte");
  assert.ok(maintenant.cellules.length >= 50);
  for (const c of maintenant.cellules) {
    assert.ok("kmh" in c.prevision.vent && "oui" in c.prevision.pluie, JSON.stringify(c));
    assert.ok(c.prevision.ventVersDeg >= 0 && c.prevision.ventVersDeg < 360);
  }
  assert.equal((await calque(j, 48)).echeanceH, 48);
  assert.equal((await j.appel("GET", `/meteo?zone=${FRANCE}&h=49`, undefined, iso(T0))).statut, 400);

  // C2 : à +12 h, une fourchette de vent et un risque de pluie.
  const douze = await calque(j, 12);
  assert.equal(douze.precision, "fourchette");
  for (const c of douze.cellules) {
    const v = c.prevision.vent;
    assert.ok("min" in v && v.min < v.max && v.min % 5 === 0 && v.max % 5 === 0, JSON.stringify(v));
    assert.ok("risquePct" in c.prevision.pluie);
  }
  // C3 : à +36 h, une tendance.
  const trente6 = await calque(j, 36);
  assert.equal(trente6.precision, "tendance");
  assert.ok(trente6.cellules.every((c) => "tendance" in c.prevision.vent));

  // C4 : le champ de vent et de pluie change d'heure en heure (fronts en mouvement).
  const champ = (v: VueCalqueMeteo) => v.cellules.map((c) => `${c.prevision.ventVersDeg}/${JSON.stringify(c.prevision.vent)}/${JSON.stringify(c.prevision.pluie)}`);
  const h0 = champ(maintenant);
  const h3 = champ(await calque(j, 3));
  const differences = h0.filter((x, i) => x !== h3[i]).length;
  assert.ok(differences > h0.length / 4, `${differences} cellules changent sur ${h0.length}`);

  // C6 : douze heures plus tard, la météo constatée est dans la fourchette annoncée, cellule par cellule.
  const constate = await calque(j, 0, T0 + 12 * H);
  assert.equal(constate.t, douze.t);
  constate.cellules.forEach((c, i) => {
    const annonce = douze.cellules[i];
    assert.deepEqual([c.lon, c.lat], [annonce.lon, annonce.lat]);
    if (!("kmh" in c.prevision.vent) || !("min" in annonce.prevision.vent)) throw new Error("forme");
    if (!("c" in c.prevision.temperature) || !("min" in annonce.prevision.temperature)) throw new Error("forme");
    assert.ok(annonce.prevision.vent.min <= c.prevision.vent.kmh && c.prevision.vent.kmh <= annonce.prevision.vent.max);
    assert.ok(annonce.prevision.temperature.min <= c.prevision.temperature.c && c.prevision.temperature.c <= annonce.prevision.temperature.max);
  });
});

test("P17-C5 : une tempête sur l'itinéraire est annoncée avant validation, sur la carte et par une notification « il faut agir »", async () => {
  // Seuil de tempête abaissé : tout vent est une tempête sur ce serveur, l'étape en traverse forcément une.
  const { base, push } = await serveurAvecPush(["evenements.tempeteVentKmh=1"]);
  const { j, jeton } = await joueurAvecPush(base);
  const a = await j.appel("POST", "/etapes/apercu", { ville: VERSAILLES }, iso(T0));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  assert.equal(a.corps.alertes[0]?.type, "tempete", JSON.stringify(a.corps.alertes));
  assert.match(a.corps.alertes[0].texte, /^Tempête prévue sur ta route vers \d+ h \d\d$/);
  assert.equal((await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(T0))).statut, 200);

  // Sur la carte : l'alerte de l'étape en cours, placée sur le tracé.
  const e = await j.appel("GET", "/etat", undefined, iso(T0 + 5 * 60_000));
  const alerte = e.corps.alertes[0];
  assert.equal(alerte?.type, "tempete", JSON.stringify(e.corps.alertes));
  assert.ok(alerte.parcouruM >= 0 && alerte.parcouruM <= e.corps.etape.distanceM);

  // La notification « il faut agir » part tout de suite.
  const recus = await distribuerJusqua(j, push, jeton, T0, T0 + 30 * 60_000, 5);
  const meteo = recus.filter((m) => m.data.type === "meteo");
  assert.equal(meteo.length, 1, JSON.stringify(recus.map((m) => m.title)));
  assert.equal(meteo[0].title, "Tempête sur ta route");
  assert.match(meteo[0].body, /Pause ou autre itinéraire/);
});
