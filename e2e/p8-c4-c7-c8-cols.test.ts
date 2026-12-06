// P8-C4 : col HC franchi → notification de fierté ; au-delà de 6 dans la journée, plus rien.
// P8-C7 : deux événements du même type à ~20 min d'écart → une seule notification.
// P8-C8 : notifications de col désactivées → plus aucune.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ARLEUF,
  CHATEAU_CHINON,
  distribuerJusqua,
  iso,
  joueurAvecPush,
  notificationsDejaEnvoyees,
  placerCoureurEnVille,
  SAULIEU,
  serveurAvecPush,
  T0,
} from "./aides.ts";

/** Fait une étape vers `ville` depuis `depart` et distribue jusqu'à une heure après l'arrivée prévue. */
async function etape(base: string, push: Parameters<typeof distribuerJusqua>[1], depart: string, ville: string, prep?: (id: string) => Promise<void>) {
  const { j, jeton } = await joueurAvecPush(base);
  await placerCoureurEnVille(j.id, depart);
  await prep?.(j.id);
  const a = await j.appel("POST", "/etapes/apercu", { ville }, iso(T0));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  assert.equal((await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(T0))).statut, 200);
  const fin = T0 + (a.corps.dureeEstimeeMin + 60) * 60_000;
  const recus = await distribuerJusqua(j, push, jeton, T0, fin, 5);
  const etat = await j.appel("GET", "/etat", undefined, iso(fin));
  const gainsCols = (etat.corps.gains as { motif: string; libelle: string; t: string }[]).filter((g) => g.motif === "col").reverse();
  return { j, apercu: a.corps, recus, gainsCols };
}

test("P8-C4 : col HC → notification de fierté ; plus rien au-delà de 6 dans la journée", async () => {
  // Le col de Château-Chinon classé HC sur ce serveur (seuil HC abaissé).
  const { base, push } = await serveurAvecPush(["cols.points.HC=8000"]);

  const premier = await etape(base, push, ARLEUF, CHATEAU_CHINON);
  const col = premier.apercu.cols[0];
  assert.equal(col?.categorie, "HC", JSON.stringify(premier.apercu.cols));
  const fierte = premier.recus.filter((m) => m.data.type === "col");
  assert.equal(fierte.length, 1, JSON.stringify(premier.recus.map((m) => m.title)));
  assert.equal(fierte[0].title, `${col.nom} franchi !`);

  // Un autre joueur a déjà reçu 6 notifications de fierté aujourd'hui (badge, ligue, grands cols…).
  const sixieme = await etape(base, push, ARLEUF, CHATEAU_CHINON, (id) =>
    notificationsDejaEnvoyees(id, Array.from({ length: 6 }, (_, k) => ({ t: T0 - (k + 1) * 20 * 60_000, type: k % 2 ? "badge" : "ligue", niveau: "fierte" }))),
  );
  assert.equal(sixieme.gainsCols.length, 1, "le col est bien franchi");
  assert.deepEqual(sixieme.recus.filter((m) => m.data.type === "col"), [], JSON.stringify(sixieme.recus.map((m) => m.title)));
  assert.ok(sixieme.recus.some((m) => m.data.type === "arrivee"), "les notifications « agir » passent toujours");
});

test("P8-C7 : deux cols à ~20 min d'écart → une seule notification", async () => {
  // Tous les cols comptent comme fierté : chacun serait notifié seul, sans l'anti-spam.
  const { base, push } = await serveurAvecPush(['notifications.categoriesFierte=["HC","1","2","3","4"]']);
  const r = await etape(base, push, CHATEAU_CHINON, SAULIEU);
  assert.ok(r.gainsCols.length >= 2, JSON.stringify(r.gainsCols));
  const ecartMin = (Date.parse(r.gainsCols[1].t) - Date.parse(r.gainsCols[0].t)) / 60_000;
  assert.ok(ecartMin >= 10 && ecartMin <= 30, `deux cols à ${ecartMin} min d'écart`);
  const cols = r.recus.filter((m) => m.data.type === "col");
  assert.equal(cols.length, 1, JSON.stringify(r.recus.map((m) => [m.title, iso(m.recuA)])));
  assert.equal(cols[0].title, `${r.gainsCols[0].libelle} franchi !`);
});

test("P8-C8 : notifications de col désactivées, le joueur n'en reçoit plus", async () => {
  const { base, push } = await serveurAvecPush(["cols.points.HC=8000"]);
  const r = await etape(base, push, ARLEUF, CHATEAU_CHINON);
  // Témoin : avec les réglages par défaut, ce col est notifié (P8-C4). Ici le joueur coupe les cols avant de partir.
  assert.ok(r.recus.some((m) => m.data.type === "col"), "témoin : col notifié par défaut");

  const { j, jeton } = await joueurAvecPush(base);
  const coupe = await j.appel("POST", "/notifications/reglages", { types: { col: false } }, iso(T0));
  assert.equal(coupe.statut, 200, JSON.stringify(coupe.corps));
  assert.deepEqual(coupe.corps.types.find((x: { type: string }) => x.type === "col"), { type: "col", actif: false });
  await placerCoureurEnVille(j.id, ARLEUF);
  const a = await j.appel("POST", "/etapes/apercu", { ville: CHATEAU_CHINON }, iso(T0));
  assert.equal((await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(T0))).statut, 200);
  const fin = T0 + (a.corps.dureeEstimeeMin + 60) * 60_000;
  const recus = await distribuerJusqua(j, push, jeton, T0, fin, 5);
  assert.deepEqual(recus.filter((m) => m.data.type === "col"), [], JSON.stringify(recus.map((m) => m.title)));
  assert.ok(recus.every((m) => !/col/.test(m.body)), "aucun col dans les résumés");
  assert.ok(recus.some((m) => m.data.type === "arrivee"), "les autres types restent actifs");
});
