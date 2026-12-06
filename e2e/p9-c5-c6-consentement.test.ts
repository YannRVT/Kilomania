// P9-C5 : moins de 15 ans + e-mail d'un parent → le parent reçoit une demande de consentement.
// P9-C6 : le parent valide → le joueur voit son compte « jeune » actif.
import assert from "node:assert/strict";
import { test } from "node:test";
import { coureursEnBase, CYCLISTE, distanceM, emailParentUnique, emailsPour, lienConsentement, nouveauCompte, POINT_ZERO, pseudoUnique } from "./aides.ts";

async function jeuneInscrit() {
  const j = await nouveauCompte();
  const parent = emailParentUnique();
  const pseudo = pseudoUnique();
  const r = await j.appel("POST", "/joueur", { pseudo, cycliste: CYCLISTE, trancheAge: "moins15", emailParent: parent, decalageHoraireMin: 60 });
  return { j, parent, pseudo, r };
}

test("P9-C5 : moins de 15 ans, le parent reçoit une demande de consentement ; le compte attend", async () => {
  const { j, parent, pseudo, r } = await jeuneInscrit();
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.compte, "attente_consentement");
  assert.equal(r.corps.emailParent, `${parent[0]}•••@kilomania.test`, "adresse masquée");

  const recus = await emailsPour(parent);
  assert.equal(recus.length, 1);
  assert.match(recus[0].subject, new RegExp(`accord.*${pseudo}`));
  assert.match(recus[0].text, /moins de 15 ans/);
  const lien = lienConsentement(recus[0]);

  // En attendant : pas de coureur, pas de jeu.
  const etat = await j.appel("GET", "/etat");
  assert.equal(etat.statut, 403);
  assert.equal(etat.corps.code, "attente_consentement");
  assert.equal((await j.appel("POST", "/etapes/apercu", { ville: "51454" })).corps.code, "attente_consentement");
  assert.equal(await coureursEnBase(j.id), 0, "aucun coureur en base");

  // Ouvrir le lien n'accorde rien (les messageries ouvrent les liens toutes seules).
  const page = await fetch(lien);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /J'accepte/);
  assert.equal((await j.appel("GET", "/etat")).statut, 403);
});

test("P9-C5 : sans e-mail de parent valide, l'inscription d'un moins de 15 ans est refusée", async () => {
  const j = await nouveauCompte();
  const r = await j.appel("POST", "/joueur", { pseudo: pseudoUnique(), cycliste: CYCLISTE, trancheAge: "moins15", emailParent: "pas-un-email" });
  assert.equal(r.statut, 400);
  assert.equal(r.corps.code, "email_parent");
  assert.equal((await j.appel("GET", "/etat")).corps.code, "sans_joueur");
});

test("P9-C6 : le parent valide, le joueur voit son compte « jeune » actif", async () => {
  const { j, parent } = await jeuneInscrit();
  const lien = lienConsentement((await emailsPour(parent))[0]);

  const accord = await fetch(lien, { method: "POST" });
  assert.equal(accord.status, 200);
  assert.match(await accord.text(), /est actif/);

  const etat = await j.appel("GET", "/etat");
  assert.equal(etat.statut, 200, JSON.stringify(etat.corps));
  assert.equal(etat.corps.joueur.compte, "jeune");
  assert.deepEqual(etat.corps.joueur.cycliste, CYCLISTE);
  assert.ok(distanceM(etat.corps.coureur.position, POINT_ZERO) < 1, "coureur créé au point zéro");

  // Deuxième clic : sans effet, un seul coureur.
  assert.equal((await fetch(lien, { method: "POST" })).status, 200);
  assert.equal((await j.appel("GET", "/etat")).corps.joueur.compte, "jeune");
  assert.equal(await coureursEnBase(j.id), 1);
});

test("P9-C6 : un lien inconnu ou remplacé n'active rien", async () => {
  const { j, parent } = await jeuneInscrit();
  const ancien = lienConsentement((await emailsPour(parent))[0]);
  const faux = ancien.replace(/[A-Za-z0-9_-]{43}$/, "A".repeat(43));
  assert.equal((await fetch(faux, { method: "POST" })).status, 404);

  // Renvoi de l'e-mail (après le délai) : l'ancien lien ne vaut plus.
  const plusTard = new Date(Date.now() + 15 * 60_000).toISOString();
  const renvoi = await j.appel("POST", "/consentement/renvoyer", undefined, plusTard);
  assert.equal(renvoi.statut, 200, JSON.stringify(renvoi.corps));
  const recus = await emailsPour(parent);
  assert.equal(recus.length, 2);
  assert.equal((await fetch(ancien, { method: "POST" })).status, 404);
  assert.equal((await j.appel("GET", "/etat")).statut, 403);
  assert.equal(await coureursEnBase(j.id), 0);
  assert.equal((await fetch(lienConsentement(recus[1]), { method: "POST" })).status, 200);
  assert.equal((await j.appel("GET", "/etat")).corps.joueur.compte, "jeune");
});
