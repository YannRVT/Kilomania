// P15-C1 : le classement des amis, par km de la semaine.
// P15-C2 : passer de km à D+ réordonne le classement.
// P15-C3 : la semaine précédente montre le classement final de cette semaine.
// P15-C4 : le classement mondial montre le top et la position du joueur.
// P15-C5 : le classement pays ne montre aucun compte « jeune ».
// P15-C6 : dans le top 100 mondial en fin de semaine : badge « Top 100 ».
//
// Une semaine tirée au hasard dans les années 2030 : les classements pays et monde de cette semaine
// ne contiennent que les joueurs de ce test.
import assert from "node:assert/strict";
import { test } from "node:test";
import { semaineDe } from "../moteur/semaine.ts";
import type { VueClassement } from "../serveur/classements.ts";
import { inscription, iso, nouveauCompte, pseudoUnique, rendreJeune, REIMS, type Joueur } from "./aides.ts";

const H = 3_600_000;

function lundiAuHasard(): number {
  const t = Date.parse("2031-01-08T12:00:00Z") + Math.floor(Math.random() * 500) * 7 * 24 * H;
  return semaineDe(t / 60_000).debut * 60_000 + 9 * H;
}

async function joueur(t: number): Promise<{ j: Joueur; pseudo: string }> {
  const j = await nouveauCompte();
  const pseudo = pseudoUnique();
  const r = await j.appel("POST", "/joueur", inscription({ pseudo, decalageHoraireMin: 60, pays: "FR" }), iso(t));
  if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
  return { j, pseudo };
}

async function rouler(j: Joueur, destination: object, t: number) {
  const a = await j.appel("POST", "/etapes/apercu", destination, iso(t));
  if (a.statut !== 200) throw new Error(JSON.stringify(a.corps));
  const v = await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(t));
  if (v.statut !== 200) throw new Error(JSON.stringify(v.corps));
}

async function classement(j: Joueur, t: number, q: string): Promise<VueClassement> {
  const r = await j.appel<VueClassement>("GET", `/classements?${q}`, undefined, iso(t));
  if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
  return r.corps;
}

const ajouter = async (a: Joueur, b: Joueur, t: number) => {
  const code = (await b.appel("GET", "/amis", undefined, iso(t))).corps.code;
  assert.equal((await a.appel("POST", "/amis", { code }, iso(t))).statut, 200);
};

test("P15-C1 à C6 : amis, km et D+, semaine précédente, monde, pays sans « jeune », badge Top 100", async () => {
  const t0 = lundiAuHasard();
  // A : vers Reims, à plat (beaucoup de km, peu de D+). B : vers la vallée de Chevreuse (moins de km, plus de D+).
  // C : un compte « jeune » qui roule. D : ami de A, ne roule pas.
  const [a, b, c, d] = await Promise.all([joueur(t0), joueur(t0), joueur(t0), joueur(t0)]);
  await rendreJeune(c.j.id);
  await ajouter(a.j, b.j, t0);
  await ajouter(a.j, d.j, t0);
  await ajouter(a.j, c.j, t0);
  await rouler(a.j, { ville: REIMS }, t0);
  await rouler(b.j, { lon: 2.05, lat: 48.7 }, t0);
  await rouler(c.j, { lon: 2.45, lat: 48.9 }, t0);
  const t = t0 + 2 * H;
  // Les joueurs consultent l'app : leurs totaux sont à jour pour les classements pays et monde.
  for (const x of [a, b, c, d]) await x.j.appel("GET", "/etat", undefined, iso(t));

  // C1 : amis, par km.
  const km = await classement(a.j, t, "portee=amis&mesure=km");
  assert.equal(km.portee, "amis");
  assert.equal(km.lignes.length, 4);
  assert.deepEqual(km.lignes.map((l) => l.rang), [1, 2, 3, 4]);
  assert.ok(km.lignes.every((l, i) => i === 0 || l.valeur <= km.lignes[i - 1].valeur), JSON.stringify(km.lignes));
  assert.equal(km.lignes.at(-1)!.pseudo, d.pseudo);
  assert.equal(km.lignes.at(-1)!.valeur, 0);
  assert.equal(km.lignes.filter((l) => l.moi).length, 1);
  // Un ami « jeune » figure chez ses amis.
  assert.ok(km.lignes.some((l) => l.pseudo === c.pseudo));

  // C2 : en D+, l'ordre change (B a monté plus que A).
  const dp = await classement(a.j, t, "portee=amis&mesure=dplus");
  assert.equal(dp.mesure, "dplus");
  assert.ok(dp.lignes.every((l, i) => i === 0 || l.valeur <= dp.lignes[i - 1].valeur));
  const rang = (v: VueClassement, p: string) => v.lignes.find((l) => l.pseudo === p)!.rang;
  assert.ok(rang(km, a.pseudo) < rang(km, b.pseudo), "A devant B en km");
  assert.ok(rang(dp, b.pseudo) < rang(dp, a.pseudo), `B devant A en D+ : ${JSON.stringify(dp.lignes)}`);

  // C4 : monde, le top et sa position ; C5 : pays, sans le compte « jeune ».
  const monde = await classement(b.j, t, "portee=monde&mesure=km");
  assert.equal(monde.portee, "monde");
  assert.deepEqual(monde.lignes.map((l) => l.pseudo), [a.pseudo, b.pseudo]);
  assert.deepEqual(monde.moi, { rang: 2, valeur: monde.lignes[1].valeur });
  assert.equal(monde.total, 2);
  const pays = await classement(a.j, t, "portee=pays&mesure=dplus");
  assert.equal(pays.pays, "FR");
  assert.ok(!pays.lignes.some((l) => l.pseudo === c.pseudo), "pas de compte jeune");
  assert.deepEqual(new Set(pays.lignes.map((l) => l.pseudo)), new Set([a.pseudo, b.pseudo]));
  const vuJeune = await classement(c.j, t, "portee=pays&mesure=km");
  assert.equal(vuJeune.exclu, true);
  assert.equal(vuJeune.moi, null);

  // Semaine suivante. C3 : la précédente montre le classement final ; C6 : badge Top 100 pour A et B.
  const t1 = t0 + 7 * 24 * H;
  const finale = await classement(a.j, t1, "portee=monde&mesure=km&semaine=precedente");
  assert.equal(finale.semaine.courante, false);
  assert.equal(Date.parse(finale.semaine.debut), t0 - 9 * H);
  assert.deepEqual(finale.lignes.map((l) => l.pseudo), [a.pseudo, b.pseudo]);
  assert.ok(finale.lignes[0].valeur >= monde.lignes[0].valeur, "classement final ≥ classement en cours");
  const amisFinal = await classement(a.j, t1, "portee=amis&mesure=km&semaine=precedente");
  assert.equal(amisFinal.lignes[0].pseudo, a.pseudo);
  const courante = await classement(a.j, t1, "portee=monde&mesure=km");
  assert.equal(courante.semaine.courante, true);

  const palmares = async (x: Joueur) => (await x.appel("GET", "/palmares", undefined, iso(t1))).corps;
  const badges = (p: { badges: { id?: string; nom: string }[] }) => JSON.stringify(p);
  assert.match(badges(await palmares(a.j)), /Top 100 mondial/);
  await classement(c.j, t1, "portee=monde&mesure=km");
  assert.doesNotMatch(badges(await palmares(c.j)), /Top 100 mondial/, "pas de badge pour un compte jeune");
});
