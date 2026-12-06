// P8-C1 : passage sous 30 % d'énergie → notification « énergie basse ».
// P8-C2 : fringale → notification, même après 6 notifications de fierté dans la journée.
// P8-C9 : un gel avalé avant le passage sous 30 % annule la notification « énergie basse » prévue.
import assert from "node:assert/strict";
import { test } from "node:test";
import { action, distribuerJusqua, iso, joueurAvecPush, modifierEtat, notificationsDejaEnvoyees, REIMS, serveurAvecPush, T0 } from "./aides.ts";

const H = 3_600_000;
const { base, push } = await serveurAvecPush();

/** Joueur avec appareil, coureur parti vers Reims (≈ 156 km) à T0. */
async function versReims() {
  const { j, jeton } = await joueurAvecPush(base);
  const a = await j.appel("POST", "/etapes/apercu", { ville: REIMS }, iso(T0));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  const v = await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(T0));
  assert.equal(v.statut, 200, JSON.stringify(v.corps));
  return { j, jeton };
}

test("P8-C1 : sous 30 % d'énergie, le joueur reçoit « énergie basse »", async () => {
  const { j, jeton } = await versReims();
  const recus = await distribuerJusqua(j, push, jeton, T0, T0 + 8 * H, 10, "energie");
  const basse = recus.filter((m) => m.data.type === "energie");
  assert.equal(basse.length, 1, JSON.stringify(recus));
  assert.match(basse[0].title, /Énergie basse/);
  assert.match(basse[0].body, /30 %/);
  // Reçue au moment du passage : l'énergie est alors juste sous 30 %.
  const e = await j.appel("GET", "/etat", undefined, iso(basse[0].recuA));
  assert.ok(e.corps.coureur.energie < 30 && e.corps.coureur.energie > 25, `énergie ${e.corps.coureur.energie}`);
});

test("P8-C2 : fringale notifiée même après 6 notifications de fierté dans la journée", async () => {
  const { j, jeton } = await versReims();
  await notificationsDejaEnvoyees(
    j.id,
    Array.from({ length: 6 }, (_, k) => ({ t: T0 - (k + 1) * 5 * 60_000, type: "col", niveau: "fierte" })),
  );
  const recus = await distribuerJusqua(j, push, jeton, T0, T0 + 10 * H, 10, "fringale");
  const fringale = recus.filter((m) => m.data.type === "fringale");
  assert.equal(fringale.length, 1, JSON.stringify(recus.map((m) => m.title)));
  assert.match(fringale[0].title, /Fringale/);
  const e = await j.appel("GET", "/etat", undefined, iso(fringale[0].recuA));
  assert.equal(e.corps.coureur.statut, "fringale");
});

test("P8-C9 : un gel avalé avant le passage sous 30 % annule la notification prévue", async () => {
  const { j, jeton } = await versReims();
  const programme = await j.appel("GET", "/notifications", undefined, iso(T0));
  const prevue = programme.corps.notifications.find((n: { type: string }) => n.type === "energie");
  assert.ok(prevue, `« énergie basse » programmée : ${JSON.stringify(programme.corps.notifications)}`);
  const tPrevu = Date.parse(prevue.envoi);

  // Un quart d'heure avant, le joueur avale un gel (préparation : un gel dans la musette).
  const avant = tPrevu - 15 * 60_000;
  assert.deepEqual(await distribuerJusqua(j, push, jeton, T0, avant, 30), []);
  await modifierEtat(j.id, (etat) => ({ ...etat, musette: { ...etat.musette, gel: 1 } }));
  const r = await action(j, { type: "manger", aliment: "gel" }, avant);
  assert.equal(r.statut, 200, JSON.stringify(r.corps));

  const recus = await distribuerJusqua(j, push, jeton, avant, tPrevu + 30 * 60_000, 5);
  assert.deepEqual(recus.filter((m) => m.data.type === "energie"), [], "rien à l'heure prévue");
  const apres = await j.appel("GET", "/notifications", undefined, iso(tPrevu + 30 * 60_000));
  const nouvelle = apres.corps.notifications.find((n: { type: string }) => n.type === "energie");
  assert.ok(!nouvelle || Date.parse(nouvelle.envoi) > tPrevu + 30 * 60_000, "l'alerte est repoussée, pas maintenue");
});
