// P8-C5 : 3 cols mineurs et 2 villes → un seul résumé (« 3 cols et 2 villes depuis… »).
// P8-C6 : événement pendant la nuit du joueur → rien la nuit, un résumé au réveil.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  action,
  ARLEUF,
  CHATEAU_CHINON,
  distribuerJusqua,
  enFile,
  heureParis,
  iso,
  joueurAvecPush,
  MONTSAUCHE,
  placerCoureurEnVille,
  serveurAvecPush,
  T0,
} from "./aides.ts";

const { base, push } = await serveurAvecPush();

test("P8-C5 : 3 cols mineurs et 2 villes, un seul résumé", async () => {
  const { j, jeton } = await joueurAvecPush(base);
  await placerCoureurEnVille(j.id, ARLEUF);
  // Arleuf → Château-Chinon (1 col), puis en file Château-Chinon → Montsauche-les-Settons (2 cols).
  const a = await j.appel("POST", "/etapes/apercu", { ville: CHATEAU_CHINON }, iso(T0));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  assert.equal((await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(T0))).statut, 200);
  const f = await enFile(j, MONTSAUCHE, T0);
  assert.equal(f.statut, 200, JSON.stringify(f.corps));

  const recus = await distribuerJusqua(j, push, jeton, T0, T0 + 6 * 3_600_000, 5);
  const etat = await j.appel("GET", "/etat", undefined, iso(T0 + 6 * 3_600_000));
  const gains = etat.corps.gains as { motif: string }[];
  assert.equal(gains.filter((g) => g.motif === "col").length, 3, "3 cols franchis");
  assert.equal(gains.filter((g) => g.motif === "ville").length, 2, "2 nouvelles villes");

  const resumes = recus.filter((m) => m.data.type === "resume");
  assert.equal(resumes.length, 1, JSON.stringify(recus.map((m) => [m.title, m.body])));
  assert.match(resumes[0].body, /^3 cols et 2 villes depuis \d+ h \d\d$/);
  // Rien d'autre que le résumé et l'arrivée finale (sans étape suivante).
  assert.deepEqual(recus.map((m) => m.data.type).sort(), ["arrivee", "resume"]);
});

test("P8-C6 : rien pendant la nuit du joueur, un résumé au réveil", async () => {
  const { j, jeton } = await joueurAvecPush(base);
  await placerCoureurEnVille(j.id, ARLEUF);
  // 22 h 55 : le joueur lance Arleuf → Château-Chinon ; 23 h, le coureur s'endort (nuit 23 h – 7 h) ;
  // 23 h 05, le joueur le réveille : il roule pendant la nuit du joueur (col, arrivée).
  const depart = heureParis(22, 55);
  const a = await j.appel("POST", "/etapes/apercu", { ville: CHATEAU_CHINON }, iso(depart));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  assert.equal((await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(depart))).statut, 200);
  const reveil = await action(j, { type: "reveiller" }, heureParis(23, 5));
  assert.equal(reveil.statut, 200, JSON.stringify(reveil.corps));

  const nuit = await distribuerJusqua(j, push, jeton, depart, heureParis(6, 55, 1), 5);
  assert.deepEqual(nuit, [], "rien pendant la nuit");
  const arrivee = await j.appel("GET", "/etat", undefined, iso(heureParis(6, 55, 1)));
  assert.equal(arrivee.corps.etape, null, "le coureur est arrivé pendant la nuit");

  const matin = await distribuerJusqua(j, push, jeton, heureParis(7, 0, 1), heureParis(7, 30, 1), 5);
  assert.equal(matin.length, 1, JSON.stringify(matin));
  assert.equal(matin[0].recuA, heureParis(7, 0, 1), "envoyé au réveil");
  assert.equal(matin[0].title, "Pendant ta nuit");
  assert.match(matin[0].body, /Arrivé à Château-Chinon/);
  assert.match(matin[0].body, /1 col et 1 ville depuis 23 h \d\d/);
});
