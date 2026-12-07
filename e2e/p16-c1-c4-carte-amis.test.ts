// P16-C1 : sur la carte, les amis avec leur pseudo et leur maillot.
// P16-C2 : sur la carte, les membres du groupe de ligue avec leur pseudo.
// P16-C3 : un ami à plus de 500 km est là, avec sa position, pour centrer la carte sur lui.
// P16-C4 : un compte « jeune » qui n'est pas un ami reste un point anonyme.
//
// Une semaine tirée au hasard dans les années 2030 : le groupe de ligue et le peloton de cette semaine
// ne contiennent que les joueurs de ce test.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { semaineDe } from "../moteur/semaine.ts";
import type { VueConnus, VuePeloton } from "../serveur/jeu.ts";
import { CYCLISTE, distanceM, inscription, iso, nouveauCompte, placerCoureurEnVille, pseudoUnique, rendreJeune, type Joueur } from "./aides.ts";

const p = JSON.parse(readFileSync(new URL("../config/parametres.json", import.meta.url), "utf8"));
const H = 3_600_000;
const MARSEILLE = "13055";
const PARIS = "1.9,48.6,3.1,49.3";

function lundiAuHasard(): number {
  const t = Date.parse("2031-01-08T12:00:00Z") + Math.floor(Math.random() * 500) * 7 * 24 * H;
  return semaineDe(t / 60_000).debut * 60_000 + 9 * H;
}

async function joueur(t: number, maillot = "rouge"): Promise<{ j: Joueur; pseudo: string }> {
  const j = await nouveauCompte();
  const pseudo = pseudoUnique();
  const r = await j.appel("POST", "/joueur", inscription({ pseudo, decalageHoraireMin: 60, cycliste: { ...CYCLISTE, maillot } }), iso(t));
  if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
  return { j, pseudo };
}

const ami = async (a: Joueur, b: Joueur, t: number) => {
  const code = (await b.appel("GET", "/amis", undefined, iso(t))).corps.code;
  assert.equal((await a.appel("POST", "/amis", { code }, iso(t))).statut, 200);
};
const couleur = (maillot: string) => p.inscription.maillots.find((m: { id: string }) => m.id === maillot).couleur;

test("P16-C1 à C4 : amis et rivaux de ligue nommés sur la carte, ami lointain, « jeune » inconnu anonyme", async () => {
  const t0 = lundiAuHasard();
  // O regarde. F : ami à Marseille, maillot bleu. L : même groupe de ligue. J : « jeune » du même groupe, pas ami.
  // K : « jeune » ami de O.
  const [o, f, l, jeune, k] = await Promise.all([joueur(t0), joueur(t0, "bleu"), joueur(t0, "vert"), joueur(t0), joueur(t0, "jaune")]);
  await Promise.all([rendreJeune(jeune.j.id), rendreJeune(k.j.id)]);
  await ami(o.j, f.j, t0);
  await ami(o.j, k.j, t0);
  await placerCoureurEnVille(f.j.id, MARSEILLE);
  // Le groupe de ligue se forme quand chacun ouvre sa ligue (O, L et J, de même niveau, même semaine).
  for (const x of [o, l, jeune]) assert.equal((await x.j.appel("GET", "/ligue", undefined, iso(t0))).statut, 200);
  const groupe = (await o.j.appel("GET", "/ligue", undefined, iso(t0))).corps.membres.map((m: { pseudo: string }) => m.pseudo);
  assert.ok(groupe.includes(l.pseudo) && groupe.includes(jeune.pseudo), JSON.stringify(groupe));

  const t = t0 + H;
  const r = await o.j.appel<VueConnus>("GET", "/connus", undefined, iso(t));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  const par = new Map(r.corps.connus.map((c) => [c.pseudo, c]));

  // C1 : les amis, pseudo et maillot ; un ami « jeune » est montré à ses amis.
  assert.equal(par.get(f.pseudo)?.lien, "ami");
  assert.equal(par.get(f.pseudo)?.couleur, couleur("bleu"));
  assert.equal(par.get(k.pseudo)?.lien, "ami");
  assert.equal(par.get(k.pseudo)?.couleur, couleur("jaune"));
  // C2 : le rival de ligue, pseudo et maillot.
  assert.equal(par.get(l.pseudo)?.lien, "ligue");
  assert.equal(par.get(l.pseudo)?.couleur, couleur("vert"));
  // C4 : le « jeune » du groupe qui n'est pas ami n'est jamais nommé ; ni soi-même.
  assert.ok(!par.has(jeune.pseudo), "jeune inconnu absent des connus");
  assert.ok(!par.has(o.pseudo));
  assert.ok(!JSON.stringify(r.corps).includes(jeune.pseudo));

  // C3 : l'ami de Marseille, à plus de 500 km, a une position pour centrer la carte, sans zone.
  const marseille = par.get(f.pseudo)!.trace[0];
  const ici = (await o.j.appel("GET", "/etat", undefined, iso(t))).corps.coureur.position as { lon: number; lat: number };
  assert.ok(distanceM(ici, marseille) > 500_000, `${distanceM(ici, marseille)} m`);

  // C4 : J roule près de O, il est sur la carte comme un point anonyme, sans pseudo.
  const vue = await o.j.appel<VuePeloton>("GET", `/peloton?zone=${PARIS}`, undefined, iso(t));
  assert.equal(vue.statut, 200);
  const nommes = new Set(r.corps.connus.map((c) => c.cle));
  const anonymes = vue.corps.cyclistes.filter((c) => !nommes.has(c.cle));
  assert.equal(anonymes.length, 1, "le seul inconnu de la zone : J");
  assert.ok(!JSON.stringify(vue.corps).includes(jeune.pseudo));
  assert.equal("pseudo" in anonymes[0], false);
});
