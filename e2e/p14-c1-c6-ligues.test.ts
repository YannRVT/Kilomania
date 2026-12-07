// P14-C1 : un nouveau joueur ouvre les classements : son groupe Bronze, 30 joueurs au plus.
// P14-C2 : un joueur roule : son score de ligue augmente (km + D+/50 m).
// P14-C3 : son rang, la zone de montée et la zone de descente.
// P14-C4 : fin de semaine, dans les premiers : palier supérieur et pignons de récompense.
// P14-C5 : fin de semaine, dans les derniers : palier inférieur.
// P14-C6 : Bronze dernier reste Bronze (Diamant premier reste Diamant : tests/ligues.test.ts).
//
// Chaque test vit dans une semaine tirée au hasard dans les années 2030 : aucun autre test ne
// partage ses groupes. Serveur dédié aux groupes de 4 (zone de 2) pour voir montées et descentes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { recompense } from "../moteur/ligues.ts";
import { semaineDe } from "../moteur/semaine.ts";
import type { VueLigue } from "../serveur/ligues.ts";
import { demarrerServeur, inscription, iso, nouveauCompte, pseudoUnique, REIMS, type Joueur } from "./aides.ts";
import { readFileSync } from "node:fs";

const p = JSON.parse(readFileSync(new URL("../config/parametres.json", import.meta.url), "utf8"));
const H = 3_600_000;

/** Lundi 9 h (heure de Paris) d'une semaine tirée au hasard entre 2031 et 2040, en ms. */
function lundiAuHasard(): number {
  const t = Date.parse("2031-01-08T12:00:00Z") + Math.floor(Math.random() * 500) * 7 * 24 * H;
  return semaineDe(t / 60_000).debut * 60_000 + 9 * H;
}

async function joueur(t: number, base?: string): Promise<Joueur> {
  const j = await nouveauCompte(base);
  const r = await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(t));
  if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
  return j;
}

async function rouler(j: Joueur, destination: object, t: number) {
  const a = await j.appel("POST", "/etapes/apercu", destination, iso(t));
  if (a.statut !== 200) throw new Error(JSON.stringify(a.corps));
  const v = await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(t));
  if (v.statut !== 200) throw new Error(JSON.stringify(v.corps));
}

async function ligue(j: Joueur, t: number): Promise<VueLigue> {
  const r = await j.appel<VueLigue>("GET", "/ligue", undefined, iso(t));
  if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
  return r.corps;
}

const pignons = async (j: Joueur, t: number) => (await j.appel("GET", "/etat", undefined, iso(t))).corps.coureur.pignons as number;

test("P14-C1 : un nouveau joueur voit son groupe Bronze, 30 joueurs au plus", async () => {
  const t0 = lundiAuHasard();
  const j = await joueur(t0);
  const v = await ligue(j, t0 + H);
  assert.equal(v.palier, "bronze");
  assert.ok(v.membres.length >= 1 && v.membres.length <= p.ligues.groupeMax, JSON.stringify(v.membres));
  assert.equal(v.membres.filter((m) => m.moi).length, 1);
  assert.equal(v.dernierResultat, null);
  assert.equal(Date.parse(v.semaine.debut), t0 - 9 * H);
});

test("P14-C2 à C6 : score en direct, zones, puis montées, descente et récompenses en fin de semaine", async () => {
  const base = await demarrerServeur(undefined, ["ligues.groupeMax=4", "ligues.zone=2"]);
  const t0 = lundiAuHasard();
  // Des étapes de longueurs différentes pour des scores distincts en fin de semaine :
  // A vers Reims (~156 km), B vers Meaux (~40 km), C à une dizaine de km ; D ne roule pas.
  const [a, b, c, d] = await Promise.all([joueur(t0, base), joueur(t0, base), joueur(t0, base), joueur(t0, base)]);
  await rouler(a, { ville: REIMS }, t0);
  await rouler(b, { lon: 2.88, lat: 48.96 }, t0 + H);
  await rouler(c, { lon: 2.45, lat: 48.9 }, t0 + 2 * H);
  for (const j of [a, b, c, d]) await ligue(j, t0 + 4 * H);

  // C2 : le score de A augmente en roulant.
  const moi = (v: VueLigue) => v.membres.find((m) => m.moi)!;
  const avant = moi(await ligue(a, t0 + 5 * H)).score;
  const apres = moi(await ligue(a, t0 + 6 * H)).score;
  assert.ok(avant > 0 && apres > avant, JSON.stringify({ avant, apres }));

  // C3 : les quatre dans le même groupe, A en tête ; zone de montée de 2, pas de descente en Bronze (C6).
  const v = await ligue(a, t0 + 6 * H);
  assert.equal(v.membres.length, 4);
  assert.deepEqual(v.membres.map((m) => m.rang), [1, 2, 3, 4]);
  assert.equal(moi(v).rang, 1);
  assert.ok(v.membres.every((m, i) => i === 0 || m.score <= v.membres[i - 1].score));
  assert.deepEqual(v.zones, { montee: 2, descente: 0 });

  // Semaine suivante : A et B montent en Argent avec leur récompense ; D, dernier en Bronze, reste en Bronze.
  const t1 = t0 + 7 * 24 * H;
  const avantA = await pignons(a, t1);
  const va = await ligue(a, t1);
  assert.deepEqual(va.dernierResultat, {
    palier: "bronze",
    rang: 1,
    taille: 4,
    resultat: "monte",
    palierSuivant: "argent",
    recompense: recompense(1, 4, "bronze", { ...p, ligues: { ...p.ligues, groupeMax: 4, zone: 2 } }),
  });
  assert.equal(va.palier, "argent");
  assert.equal((await pignons(a, t1)) - avantA, va.dernierResultat!.recompense, "récompense créditée");
  await ligue(a, t1);
  assert.equal((await pignons(a, t1)) - avantA, va.dernierResultat!.recompense, "une seule fois");

  const vd = await ligue(d, t1);
  assert.equal(vd.dernierResultat?.rang, 4);
  assert.equal(vd.dernierResultat?.resultat, "reste");
  assert.equal(vd.dernierResultat?.recompense, 0, "pas de récompense sans avoir roulé");
  assert.equal(vd.palier, "bronze");

  // En Argent, A roule et B non : à la fin de la semaine, A monte en Or et B redescend en Bronze (C5).
  const vb = await ligue(b, t1);
  assert.equal(vb.palier, "argent");
  assert.deepEqual(vb.zones, { montee: 1, descente: 1 });
  await rouler(a, { lon: 4.363, lat: 48.957 }, t1 + H);
  const t2 = t1 + 7 * 24 * H;
  const fa = await ligue(a, t2);
  assert.equal(fa.dernierResultat?.resultat, "monte");
  assert.equal(fa.palier, "or");
  const fb = await ligue(b, t2);
  assert.equal(fb.dernierResultat?.resultat, "descend");
  assert.equal(fb.dernierResultat?.palierSuivant, "bronze");
  assert.equal(fb.palier, "bronze");
});
