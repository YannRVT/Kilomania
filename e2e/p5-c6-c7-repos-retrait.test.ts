// P5-C6 : un coureur arrive sans étape suivante, statut « repos » et énergie qui remonte lentement.
// P5-C7 : un joueur supprime une étape de la file, il voit la file mise à jour.
import assert from "node:assert/strict";
import { test } from "node:test";
import { coureurAvecFile, iso, joueurAvecApercu, T0, VERSAILLES } from "./aides.ts";

test("P5-C6 : arrivé sans étape suivante, le coureur se repose et récupère 5 %/h", async () => {
  const { j, apercu } = await joueurAvecApercu(VERSAILLES);
  const v = (await j.appel("POST", `/etapes/${apercu.corps.id}/valider`, undefined, iso(T0))).corps;
  const fin = Date.parse(v.etape.arriveePrevue);
  const a = (await j.appel("GET", "/etat", undefined, iso(fin + 10 * 60_000))).corps;
  assert.equal(a.coureur.statut, "repos");
  assert.equal(a.etape, null);
  assert.deepEqual(a.file, []);
  const b = (await j.appel("GET", "/etat", undefined, iso(fin + 70 * 60_000))).corps;
  assert.equal(b.coureur.statut, "repos");
  assert.ok(Math.abs(b.coureur.energie - Math.min(100, a.coureur.energie + 5)) < 0.01, `${a.coureur.energie} → ${b.coureur.energie}`);
});

test("P5-C7 : retirer la 2e étape de la file retire aussi la 3e (elle partait de son arrivée)", async () => {
  const j = await coureurAvecFile();
  const e = (await j.appel("GET", "/etat", undefined, iso(T0))).corps;
  const r = await j.appel("POST", `/etapes/${e.file[1].id}/retirer`, undefined, iso(T0 + 60_000));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.deepEqual(r.corps.file.map((f: { arrivee: { nom: string } }) => f.arrivee.nom), ["Rambouillet"]);
  // Retirer la dernière ne touche qu'elle ; l'étape en cours ne se retire pas.
  const r2 = await j.appel("POST", `/etapes/${e.file[0].id}/retirer`, undefined, iso(T0 + 20 * 60_000));
  assert.equal(r2.statut, 200, JSON.stringify(r2.corps));
  assert.deepEqual(r2.corps.file, []);
  assert.match(r2.corps.etape.arrivee.nom, /Versailles/);
  const r3 = await j.appel("POST", `/etapes/${e.etape.id}/retirer`, undefined, iso(T0 + 30 * 60_000));
  assert.equal(r3.corps.code, "etape_en_cours");
});
