// P13-C1 : saisir le code ami d'un autre joueur l'ajoute à la liste d'amis (des deux côtés : amitié symétrique).
// P13-C2 : ouvrir un lien de partage reçu montre l'invitation et permet d'ajouter l'ami.
// P13-C3 : un code ami invalide donne un message d'erreur.
// P13-C4 : un joueur sans ami a une liste vide et un lien de partage à envoyer.
// P13-C5 : un ami franchit un col, le joueur voit « <pseudo> a passé le col … » dans son fil.
// P13-C6 : après le retrait d'un ami, son activité disparaît du fil (des deux côtés).
import assert from "node:assert/strict";
import { test } from "node:test";
import { ARLEUF, CHATEAU_CHINON, etapeComplete, inscription, iso, nouveauCompte, placerCoureurEnVille, pseudoUnique, T0, type Joueur } from "./aides.ts";

type Ami = { pseudo: string; code: string; depuis: string; niveau: number };
type VueAmis = { code: string; lien: string; amis: Ami[]; fil: { t: string; pseudo: string; texte: string }[] };

async function joueur(): Promise<{ j: Joueur; pseudo: string }> {
  const j = await nouveauCompte();
  const pseudo = pseudoUnique();
  const cree = await j.appel("POST", "/joueur", inscription({ pseudo, decalageHoraireMin: 120 }), iso(T0));
  if (cree.statut !== 200) throw new Error(JSON.stringify(cree.corps));
  return { j, pseudo };
}
const amis = async (j: Joueur, t = T0) => (await j.appel<VueAmis>("GET", "/amis", undefined, iso(t))).corps;

test("P13-C4 : un joueur sans ami a une liste vide et un lien de partage à envoyer", async () => {
  const { j } = await joueur();
  const v = await amis(j);
  assert.match(v.code, /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/);
  assert.ok(v.lien.endsWith(`/ami/${v.code}`), v.lien);
  assert.deepEqual(v.amis, []);
  assert.deepEqual(v.fil, []);
});

test("P13-C1 : saisir le code ami d'un autre joueur l'ajoute, des deux côtés", async () => {
  const [a, b] = await Promise.all([joueur(), joueur()]);
  const codeB = (await amis(b.j)).code;
  // Saisie tolérante : minuscules et espaces.
  const r = await a.j.appel<VueAmis>("POST", "/amis", { code: ` ${codeB.slice(0, 3).toLowerCase()} ${codeB.slice(3)} ` }, iso(T0));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.deepEqual(r.corps.amis.map((x) => [x.pseudo, x.code]), [[b.pseudo, codeB]]);
  assert.deepEqual((await amis(b.j)).amis.map((x) => x.pseudo), [a.pseudo]);
  // Ajouter deux fois : refus lisible, toujours un seul ami.
  const deux = await a.j.appel("POST", "/amis", { code: codeB }, iso(T0));
  assert.equal(deux.statut, 409);
  assert.match(deux.corps.message, /déjà dans tes amis/);
  const reciproque = await b.j.appel("POST", "/amis", { code: (await amis(a.j)).code }, iso(T0));
  assert.equal(reciproque.statut, 409, "l'amitié est symétrique : B est déjà ami de A");
});

test("P13-C2 : le lien de partage montre l'invitation, puis l'ami s'ajoute", async () => {
  const [a, b] = await Promise.all([joueur(), joueur()]);
  const { lien, code } = await amis(b.j);
  // La page du lien, ouverte sans compte, présente l'invitation et ouvre l'app.
  const pageWeb = await fetch(lien);
  assert.equal(pageWeb.status, 200);
  const html = await pageWeb.text();
  assert.ok(html.includes(b.pseudo), "le pseudo de l'invitant");
  assert.ok(html.includes(`kilomania://ami/${code}`), "le lien vers l'app");
  // Dans l'app : l'invitation, puis l'ajout.
  const inv = await a.j.appel("GET", `/amis/invitation?code=${code}`, undefined, iso(T0));
  assert.equal(inv.statut, 200);
  assert.deepEqual(inv.corps, { pseudo: b.pseudo, code, deja: false, soiMeme: false });
  assert.equal((await a.j.appel("POST", "/amis", { code }, iso(T0))).statut, 200);
  assert.equal((await a.j.appel("GET", `/amis/invitation?code=${code}`, undefined, iso(T0))).corps.deja, true);
});

test("P13-C3 : un code ami invalide donne un message d'erreur", async () => {
  const { j } = await joueur();
  for (const code of ["", "ABC", "0O1IL0", "ABCDEFG"]) {
    const r = await j.appel("POST", "/amis", { code }, iso(T0));
    assert.equal(r.statut, 404, code);
    assert.equal(r.corps.code, "code_inconnu");
    assert.match(r.corps.message, /Aucun joueur avec ce code ami/);
  }
  const page = await fetch(`${(await amis(j)).lien.replace(/\/ami\/.*$/, "")}/ami/ZZ`);
  assert.equal(page.status, 404);
  const soi = await j.appel("POST", "/amis", { code: (await amis(j)).code }, iso(T0));
  assert.equal(soi.statut, 400);
  assert.match(soi.corps.message, /ton propre code/);
  assert.deepEqual((await amis(j)).amis, []);
});

test("P13-C5 et P13-C6 : le col franchi par un ami apparaît dans le fil, puis disparaît au retrait", async () => {
  const [a, b] = await Promise.all([joueur(), joueur()]);
  await a.j.appel("POST", "/amis", { code: (await amis(b.j)).code }, iso(T0));
  await placerCoureurEnVille(b.j.id, ARLEUF);
  const etape = await etapeComplete(b.j, CHATEAU_CHINON, T0);
  const col = (etape.apres.gains as { motif: string; libelle: string | null }[]).find((g) => g.motif === "col" && g.libelle);
  assert.ok(col, "l'étape Arleuf → Château-Chinon passe un col nommé");

  const fil = (await amis(a.j, etape.t)).fil;
  const textes = fil.map((x) => x.texte);
  assert.ok(
    textes.some((x) => x.startsWith(`${b.pseudo} a passé `) && x.toLowerCase().includes(col.libelle!.toLowerCase().replace(/^(col|côte|mont) /, ""))),
    JSON.stringify(textes),
  );
  assert.ok(textes.includes(`${b.pseudo} a terminé son étape à Château-Chinon (Ville)`), JSON.stringify(textes));
  assert.ok(fil.every((x) => x.pseudo === b.pseudo));
  // B ne voit pas sa propre activité dans son fil, et A n'a rien fait.
  assert.deepEqual((await amis(b.j, etape.t)).fil, []);

  const r = await a.j.appel<VueAmis>("POST", "/amis/retirer", { code: (await amis(b.j)).code }, iso(etape.t));
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps.amis, []);
  assert.deepEqual(r.corps.fil, [], "plus aucune activité de l'ancien ami");
  assert.deepEqual((await amis(b.j, etape.t)).amis, [], "retiré des deux côtés");
});
