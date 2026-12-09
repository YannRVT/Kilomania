// Phase 20 : boutique de packs de pignons. Le store et RevenueCat sont remplacés par un faux service qui
// répond comme l'API REST de RevenueCat (GET /v1/subscribers/:id) ; tout le reste est la vraie pile.
// P20-C1 : un joueur ouvre la boutique, il voit les 5 packs avec leur nombre de pignons et leur prix en euros.
// P20-C2 : un joueur achète son premier pack Bidon, il voit 2 000 pignons crédités.
// P20-C3 : le même joueur achète un deuxième pack Bidon, il voit 1 000 pignons crédités.
// P20-C4 : un joueur annule l'achat dans la fenêtre du store : son solde est inchangé.
// P20-C5 : un achat échoue côté store : message d'erreur, aucun pignon crédité ni débité.
// P20-C6 : sans pignons suffisants, le serveur donne le montant manquant (l'app ajoute comment en gagner et le lien vers les packs).
// P20-C7 : un achat en attente d'autorisation parentale n'est pas crédité tant que le store ne l'a pas accepté.
// P20-C8 : un joueur restaure ses achats, son solde est intact (aucun reçu crédité deux fois).
// Invariants : un reçu n'est crédité qu'une fois ; le bonus de premier achat n'est accordé qu'une fois par compte.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { action, demarrerServeur, inscription, iso, nouveauCompte, pseudoUnique, T0, type Joueur } from "./aides.ts";

const CLE = "sk_test_kilomania";
type Achat = { id: string; purchase_date: string; store: string };

/** Faux RevenueCat : achats ponctuels validés par joueur ; `panne` simule un store indisponible. */
const store = { achats: new Map<string, Record<string, Achat[]>>(), panne: false, appels: 0 };
const faux = createServer((req, res) => {
  store.appels++;
  if (req.headers.authorization !== `Bearer ${CLE}`) return res.writeHead(401).end("{}");
  if (store.panne) return res.writeHead(500, { "content-type": "application/json" }).end('{"message":"store"}');
  const id = decodeURIComponent(/^\/v1\/subscribers\/([^/?]+)/.exec(req.url ?? "")?.[1] ?? "");
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ subscriber: { non_subscriptions: store.achats.get(id) ?? {} } }));
});
await new Promise<void>((ok) => faux.listen(0, "127.0.0.1", ok));
after(() => faux.close());
const URL_RC = `http://127.0.0.1:${(faux.address() as AddressInfo).port}`;
const BASE = await demarrerServeur(undefined, [], undefined, { url: URL_RC, cle: CLE });

let numero = 0;
/** Le store valide un achat (comme après le paiement) : il apparaît chez RevenueCat. */
function payer(joueurId: string, produit: string, id = `GPA.${Date.now()}.${++numero}`): string {
  const achats = store.achats.get(joueurId) ?? {};
  (achats[produit] ??= []).push({ id, purchase_date: new Date(Date.UTC(2027, 3, 6, 7, numero)).toISOString(), store: "play_store" });
  store.achats.set(joueurId, achats);
  return id;
}

async function joueur(): Promise<Joueur> {
  const j = await nouveauCompte(BASE);
  const r = await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique() }), iso(T0));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  return j;
}
const solde = async (j: Joueur) => (await j.appel("GET", "/etat", undefined, iso(T0))).corps.coureur.pignons as number;
const synchroniser = (j: Joueur) => j.appel("POST", "/achats", undefined, iso(T0));

test("P20-C1 : la boutique montre les 5 packs, pignons et prix en euros", async () => {
  const j = await joueur();
  const r = await j.appel("GET", "/boutique", undefined, iso(T0));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.disponible, true);
  assert.equal(r.corps.premierAchatDouble, true);
  assert.deepEqual(
    r.corps.packs.map((p: any) => [p.nom, p.euros, p.pignons, p.pignonsCredites]),
    [
      ["Bidon", 0.99, 1000, 2000],
      ["Musette", 4.99, 5500, 11000],
      ["Sacoche", 9.99, 12000, 24000],
      ["Coffre de voiture suiveuse", 19.99, 26000, 52000],
      ["Camion d'équipe", 49.99, 70000, 140000],
    ],
  );
});

test("P20-C2/C3 : premier Bidon = 2 000 pignons, deuxième Bidon = 1 000 ; rejouer ne crédite rien", async () => {
  const j = await joueur();
  const avant = await solde(j);
  payer(j.id, "pignons_bidon");
  const r1 = await synchroniser(j);
  assert.equal(r1.statut, 200, JSON.stringify(r1.corps));
  assert.deepEqual(r1.corps.credites, [{ pack: "Bidon", pignons: 2000 }]);
  assert.equal(r1.corps.premierAchatDouble, false);
  assert.equal(await solde(j), avant + 2000);

  payer(j.id, "pignons_bidon");
  const r2 = await synchroniser(j);
  assert.deepEqual(r2.corps.credites, [{ pack: "Bidon", pignons: 1000 }]);
  assert.equal(await solde(j), avant + 3000);

  // Invariant : rejouer la synchronisation (ou un double appel) ne recrédite aucun reçu.
  const [r3, r4] = await Promise.all([synchroniser(j), synchroniser(j)]);
  assert.deepEqual([r3.corps.credites, r4.corps.credites], [[], []]);
  assert.equal(await solde(j), avant + 3000);
});

test("Invariant : deux achats crédités d'un coup, seul le premier est doublé", async () => {
  const j = await joueur();
  const avant = await solde(j);
  payer(j.id, "pignons_musette");
  payer(j.id, "pignons_bidon");
  const r = await synchroniser(j);
  assert.deepEqual(r.corps.credites, [
    { pack: "Musette", pignons: 11000 },
    { pack: "Bidon", pignons: 1000 },
  ]);
  assert.equal(await solde(j), avant + 12000);
});

test("P20-C4/C7 : achat annulé ou en attente d'un parent, rien n'est crédité", async () => {
  // Annulé ou en attente d'autorisation : le store n'a rien validé, RevenueCat n'a aucun achat.
  const j = await joueur();
  const avant = await solde(j);
  const r = await synchroniser(j);
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps.credites, []);
  assert.equal(r.corps.premierAchatDouble, true);
  assert.equal(await solde(j), avant);
});

test("P20-C5 : store en panne, erreur claire et solde inchangé ; l'achat est crédité ensuite, une fois", async () => {
  const j = await joueur();
  const avant = await solde(j);
  payer(j.id, "pignons_bidon");
  store.panne = true;
  try {
    const r = await synchroniser(j);
    assert.equal(r.statut, 502);
    assert.equal(r.corps.code, "store");
    assert.match(r.corps.message, /Aucun pignon/);
  } finally {
    store.panne = false;
  }
  assert.equal(await solde(j), avant);
  assert.deepEqual((await synchroniser(j)).corps.credites, [{ pack: "Bidon", pignons: 2000 }]);
  assert.equal(await solde(j), avant + 2000);
});

test("P20-C6 : sans assez de pignons pour un article, le montant manquant est donné", async () => {
  const j = await joueur();
  const r = await action(j, { type: "acheterRavito", aliment: "gel", quantite: 1 }, T0);
  assert.equal(r.statut, 402);
  assert.equal(r.corps.manque, 200 - (await solde(j)));
});

test("P20-C8 : restaurer ses achats garde le solde intact ; un reçu transféré à un autre compte n'est pas recrédité", async () => {
  const j = await joueur();
  const recu = payer(j.id, "pignons_sacoche");
  await synchroniser(j);
  const apres = await solde(j);
  // Restauration sur le même compte : RevenueCat renvoie les mêmes reçus, rien de nouveau.
  assert.deepEqual((await synchroniser(j)).corps.credites, []);
  assert.equal(await solde(j), apres);
  // Le même reçu présenté par un autre compte (transfert du store) : déjà crédité, ignoré.
  const autre = await joueur();
  const avantAutre = await solde(autre);
  payer(autre.id, "pignons_sacoche", recu);
  assert.deepEqual((await synchroniser(autre)).corps.credites, []);
  assert.equal(await solde(autre), avantAutre);
});

test("Produit inconnu ignoré, boutique fermée sans clé RevenueCat", async () => {
  const j = await joueur();
  payer(j.id, "abonnement_autre_app");
  assert.deepEqual((await synchroniser(j)).corps.credites, []);

  const sansCle = await demarrerServeur(undefined, [], undefined, undefined);
  const k = await nouveauCompte(sansCle);
  await k.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique() }), iso(T0));
  assert.equal((await k.appel("GET", "/boutique", undefined, iso(T0))).corps.disponible, false);
  const r = await k.appel("POST", "/achats", undefined, iso(T0));
  assert.equal(r.statut, 503);
  assert.equal(r.corps.code, "boutique_fermee");
});
