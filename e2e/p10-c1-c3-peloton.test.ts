// P10-C1 : dans une zone où roulent d'autres joueurs, au plus 30 points anonymes qui avancent.
// P10-C2 : un cycliste anonyme montre son niveau, son étape en cours et ses badges récents, sans pseudo.
// P10-C3 : une zone sans autre joueur ne montre personne, sans erreur.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { coureurEnRoute, demarrerServeur, distanceM, inscription, iso, nouveauCompte, pseudoUnique, T0 } from "./aides.ts";

const p = JSON.parse(readFileSync(new URL("../config/parametres.json", import.meta.url), "utf8"));
const PARIS = "1.9,48.6,3.1,49.3";
const OUESSANT = "-5.2,48.42,-5.0,48.5";
const H = 3_600_000;

/** Trois coureurs partis de Notre-Dame vers Reims à T0, et un joueur qui regarde. */
const autres = await Promise.all([coureurEnRoute(), coureurEnRoute(), coureurEnRoute()]);
const observateur = await nouveauCompte();
const pseudoObservateur = pseudoUnique();
assert.equal((await observateur.appel("POST", "/joueur", inscription({ pseudo: pseudoObservateur }), iso(T0))).statut, 200);
const pseudosAutres = await Promise.all(autres.map(async (j) => (await j.appel("GET", "/etat", undefined, iso(T0))).corps.joueur.pseudo as string));

const regarder = (zone: string, t: number, j = observateur) => j.appel("GET", `/peloton?zone=${zone}`, undefined, iso(t));

test("P10-C1 : au plus 30 points anonymes, dans la zone, qui avancent", async () => {
  assert.equal(p.peloton.max, 30);
  const r = await regarder(PARIS, T0 + H / 2);
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  const { cyclistes } = r.corps;
  assert.ok(cyclistes.length >= 3 && cyclistes.length <= 30, `${cyclistes.length} cyclistes`);
  const [ouest, sud, est, nord] = PARIS.split(",").map(Number);
  for (const c of cyclistes) {
    const { lon, lat } = c.trace[0];
    assert.ok(lon >= ouest && lon <= est && lat >= sud && lat <= nord, "dans la zone visible");
    assert.equal(c.trace.length, p.peloton.dureeMin / p.peloton.pasMin + 1);
    assert.equal(Date.parse(c.trace[0].t), T0 + H / 2);
  }
  // Nos trois coureurs roulent : ils avancent sur l'heure à venir, et la position suivante est bien
  // celle que le serveur donne une demi-heure plus tard.
  const roulent = cyclistes.filter((c: any) => distanceM(c.trace[0], c.trace.at(-1)) > 5_000);
  assert.ok(roulent.length >= 3, `${roulent.length} cyclistes qui avancent`);
  const plusTard = (await regarder(PARIS, T0 + H)).corps.cyclistes;
  for (const c of roulent.slice(0, 3)) {
    const meme = plusTard.find((x: any) => x.cle === c.cle);
    assert.ok(meme, "même clé d'un appel à l'autre");
    assert.ok(distanceM(meme.trace[0], c.trace[6]) < 1, "position annoncée = position constatée");
  }
  // Moi, je ne fais pas partie de mon peloton.
  const moi = await regarder(PARIS, T0 + H / 2, autres[0]);
  // Vu par l'un des trois : il disparaît de son propre peloton (à sa position), l'observateur y apparaît.
  const cles = (l: any[]) => new Set(l.map((x) => x.cle));
  const vusParMoi = cles(moi.corps.cyclistes);
  const absents = cyclistes.filter((c: any) => !vusParMoi.has(c.cle));
  const nouveaux = moi.corps.cyclistes.filter((c: any) => !cles(cyclistes).has(c.cle));
  assert.equal(absents.length, 1, "soi-même exclu");
  assert.equal(nouveaux.length, 1, "l'observateur apparaît");
  const maPosition = (await autres[0].appel("GET", "/etat", undefined, iso(T0 + H / 2))).corps.coureur.position;
  assert.ok(distanceM(absents[0].trace[0], maPosition) < 1, "le cycliste exclu est bien moi");
});

test("P10-C1 : le nombre de points est plafonné", async () => {
  const base = await demarrerServeur(undefined, ["peloton.max=2"]);
  const j = await nouveauCompte(base);
  assert.equal((await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique() }), iso(T0))).statut, 200);
  const r = await regarder(PARIS, T0 + H / 2, j);
  assert.equal(r.corps.cyclistes.length, 2);
});

test("P10-C2 : niveau, étape en cours et badges récents, sans pseudo", async () => {
  const r = await regarder(PARIS, T0 + H / 2);
  const c = r.corps.cyclistes.find((x: any) => x.etape?.arrivee === "Reims");
  assert.ok(c, JSON.stringify(r.corps.cyclistes.map((x: any) => x.etape)));
  assert.equal(c.niveau, 1);
  assert.ok(c.etape.distanceM > 100_000 && c.etape.parcouruM > 5_000 && c.etape.parcouruM < c.etape.distanceM, JSON.stringify(c.etape));
  assert.ok(Array.isArray(c.badges));
  assert.deepEqual(Object.keys(c).sort(), ["badges", "cle", "etape", "niveau", "trace"]);
  // Rien qui identifie un joueur : ni pseudo, ni identifiant de compte.
  const brut = JSON.stringify(r.corps);
  for (const pseudo of pseudosAutres) assert.ok(!brut.includes(pseudo), `pseudo ${pseudo} absent`);
  for (const j of autres) assert.ok(!brut.includes(j.id), "identifiant de compte absent");
});

test("P10-C3 : zone sans autre joueur, aucun cycliste et aucune erreur", async () => {
  const r = await regarder(OUESSANT, T0 + H / 2);
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps, { cyclistes: [] });
  // Vue trop dézoomée : rien non plus, sans erreur.
  const large = await regarder("-5,42,8,51", T0 + H / 2);
  assert.equal(large.statut, 200);
  assert.deepEqual(large.corps, { cyclistes: [] });
});

test("zone mal formée : refus clair", async () => {
  const r = await regarder("abc", T0);
  assert.equal(r.statut, 400);
  assert.equal(r.corps.code, "zone");
});
