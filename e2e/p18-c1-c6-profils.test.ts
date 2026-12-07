// P18-C1 : 10e col franchi → profil Grimpeur palier 1, son badge et son maillot.
// P18-C2 : Grimpeur palier 1 → vitesse en montée plus élevée qu'avant.
// P18-C3 : 1 000 km atteints → profil Baroudeur palier 1.
// P18-C4 : 25e nouvelle ville → profil Aventurier palier 1, 4 étapes en file.
// P18-C5 : aucun profil à vendre (ni dans les offres, ni par une action d'achat).
// P18-C6 : le Profil montre la progression vers le palier suivant de chaque profil.
//
// Les compteurs sont amenés juste sous le seuil par l'état enregistré ; le seuil est franchi en roulant.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { VueProfil } from "../serveur/jeu.ts";
import { ARLEUF, CHATEAU_CHINON, etapeComplete, inscription, iso, modifierEtat, nouveauCompte, placerCoureurEnVille, pseudoUnique, T0, VERSAILLES, type Joueur } from "./aides.ts";

async function joueur(): Promise<Joueur> {
  const j = await nouveauCompte();
  const r = await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(T0));
  if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
  return j;
}
const vueProfil = async (j: Joueur, t: number) => (await j.appel<VueProfil>("GET", "/profil", undefined, iso(t))).corps;
const profilDe = (v: VueProfil, id: string) => v.profils.find((x) => x.id === id)!;
const faux = (n: number, prefixe: string) => Object.fromEntries(Array.from({ length: n }, (_, k) => [`${prefixe}-${k}`, T0 - 1]));

test("P18-C1, C2, C5, C6 : 10e col → Grimpeur 1, badge, maillot, plus rapide en montée ; rien à vendre ; progression", async () => {
  const [g, temoin] = await Promise.all([joueur(), joueur()]);
  // G a 9 cols (fictifs) ; le témoin, aucun. Les deux partent d'Arleuf, la route de Château-Chinon passe un col.
  await modifierEtat(g.id, (e) => ({ ...e, colsFranchis: faux(9, "test-col") }));
  await Promise.all([placerCoureurEnVille(g.id, ARLEUF), placerCoureurEnVille(temoin.id, ARLEUF)]);

  // C6 : avant, la progression vers le palier 1.
  const avant = await vueProfil(g, T0);
  assert.deepEqual(
    avant.profils.map((x) => [x.id, x.palier, x.suivant?.seuil]),
    [["grimpeur", 0, 10], ["baroudeur", 0, 1000], ["aventurier", 0, 25]],
  );
  assert.equal(profilDe(avant, "grimpeur").valeur, 9);
  assert.equal(profilDe(avant, "grimpeur").maillot.debloque, false);
  assert.ok(!avant.maillots.some((m) => m.id === "grimpeur"));
  // Le maillot de profil ne se prend pas avant d'être gagné.
  assert.equal((await g.appel("POST", "/maillot", { maillot: "grimpeur" }, iso(T0))).statut, 400);

  const etape = await etapeComplete(g, CHATEAU_CHINON, T0);
  const apres = await vueProfil(g, etape.t);
  const grimpeur = profilDe(apres, "grimpeur");
  // C1 : palier 1, son effet, son badge et son maillot.
  assert.equal(grimpeur.palier, 1);
  assert.match(grimpeur.effet ?? "", /vitesse en montée/);
  assert.deepEqual(grimpeur.suivant && [grimpeur.suivant.palier, grimpeur.suivant.seuil], [2, 50]);
  assert.equal(grimpeur.maillot.debloque, true);
  assert.ok(apres.maillots.some((m) => m.id === "grimpeur"));
  const palmares = (await g.appel("GET", "/palmares", undefined, iso(etape.t))).corps;
  assert.match(JSON.stringify(palmares), /Grimpeur bronze/);
  const porte = await g.appel<VueProfil>("POST", "/maillot", { maillot: "grimpeur" }, iso(etape.t));
  assert.equal(porte.statut, 200, JSON.stringify(porte.corps));
  assert.equal(porte.corps.maillot, "grimpeur");
  const etat = (await g.appel("GET", "/etat", undefined, iso(etape.t))).corps;
  assert.equal(etat.joueur.apparence.couleur, grimpeur.maillot.couleur);

  // C2 : sur la même montée (retour vers Arleuf), G est plus rapide que le témoin sans profil.
  await Promise.all([placerCoureurEnVille(g.id, CHATEAU_CHINON), placerCoureurEnVille(temoin.id, CHATEAU_CHINON)]);
  const duree = async (j: Joueur) => {
    await modifierEtat(j.id, (e) => ({ ...e, energie: 100, niveau: 1, xp: 0 }));
    const a = await j.appel("POST", "/etapes/apercu", { ville: ARLEUF }, iso(etape.t));
    assert.equal(a.statut, 200, JSON.stringify(a.corps));
    return a.corps.dureeEstimeeMin as number;
  };
  const [dg, dt] = [await duree(g), await duree(temoin)];
  assert.ok(dg < dt, `Grimpeur ${dg} min, témoin ${dt} min`);

  // C5 : rien à vendre. La boutique de l'app (onglet Ravito, en attendant celle des packs en phase 20) ne
  // propose que gel et barre ; l'achat d'un profil est refusé et le maillot de profil ne s'achète pas.
  const ravito = (await g.appel("GET", "/etat", undefined, iso(etape.t))).corps.ravito;
  assert.deepEqual(Object.keys(ravito).filter((k) => typeof ravito[k] === "object").sort(), ["barre", "gel"]);
  assert.doesNotMatch(JSON.stringify(ravito), /grimpeur|baroudeur|aventurier|profil/i);
  const achat = await g.appel("POST", "/actions", { type: "acheterProfil", profil: "grimpeur" }, iso(etape.t));
  assert.equal(achat.statut, 400);
  assert.equal((await temoin.appel("POST", "/maillot", { maillot: "grimpeur" }, iso(etape.t))).statut, 400);
});

test("P18-C3 : 1 000 km atteints → profil Baroudeur palier 1", async () => {
  const j = await joueur();
  await modifierEtat(j.id, (e) => ({ ...e, distanceM: 999_000 }));
  const etape = await etapeComplete(j, VERSAILLES, T0);
  const b = profilDe(await vueProfil(j, etape.t), "baroudeur");
  assert.equal(b.palier, 1);
  assert.ok(b.valeur >= 1000);
  assert.match(b.effet ?? "", /consommation/);
  assert.deepEqual(b.suivant && b.suivant.seuil, 5000);
});

test("P18-C4 : 25e nouvelle ville → profil Aventurier palier 1 et 4 étapes en file", async () => {
  const j = await joueur();
  await modifierEtat(j.id, (e) => ({ ...e, villesVisitees: Array.from({ length: 24 }, (_, k) => `test-${k}`) }));
  const avant = (await j.appel("GET", "/etat", undefined, iso(T0))).corps;
  assert.equal(avant.itineraire.fileMax, 3);
  const etape = await etapeComplete(j, VERSAILLES, T0);
  const a = profilDe(await vueProfil(j, etape.t), "aventurier");
  assert.equal(a.palier, 1);
  assert.equal(a.valeur, 25);
  const apres = (await j.appel("GET", "/etat", undefined, iso(etape.t))).corps;
  assert.equal(apres.itineraire.fileMax, 4);
});
