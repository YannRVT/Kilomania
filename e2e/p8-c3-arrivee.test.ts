// P8-C3 : le coureur arrive sans étape suivante → notification.
import assert from "node:assert/strict";
import { test } from "node:test";
import { distribuerJusqua, iso, joueurAvecPush, serveurAvecPush, T0, VERSAILLES } from "./aides.ts";

test("P8-C3 : arrivée sans étape suivante, le joueur est prévenu", async () => {
  const { base, push } = await serveurAvecPush();
  const { j, jeton } = await joueurAvecPush(base);
  const a = await j.appel("POST", "/etapes/apercu", { ville: VERSAILLES }, iso(T0));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  assert.equal((await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(T0))).statut, 200);

  const recus = await distribuerJusqua(j, push, jeton, T0, T0 + (a.corps.dureeEstimeeMin + 60) * 60_000, 5);
  const arrivee = recus.filter((m) => m.data.type === "arrivee");
  assert.equal(arrivee.length, 1, JSON.stringify(recus.map((m) => m.title)));
  assert.equal(arrivee[0].title, "Arrivé à Versailles");
  const e = await j.appel("GET", "/etat", undefined, iso(arrivee[0].recuA));
  assert.equal(e.corps.etape, null, "plus d'étape en cours");
  assert.equal(e.corps.file.length, 0);
});
