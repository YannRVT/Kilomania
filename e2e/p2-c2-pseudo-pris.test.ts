// P2-C2 : un joueur saisit un pseudo déjà pris, il voit un message qui lui demande d'en choisir un autre.
import assert from "node:assert/strict";
import { test } from "node:test";
import { inscription, nouveauCompte, pseudoUnique } from "./aides.ts";

test("P2-C2 : un pseudo déjà pris (même avec une autre casse) est refusé avec un message clair", async () => {
  const pseudo = pseudoUnique();
  const a = await nouveauCompte();
  assert.equal((await a.appel("POST", "/joueur", inscription({ pseudo }))).statut, 200);

  const b = await nouveauCompte();
  for (const essai of [pseudo, pseudo.toUpperCase()]) {
    const r = await b.appel("POST", "/joueur", inscription({ pseudo: essai }));
    assert.equal(r.statut, 409, essai);
    assert.equal(r.corps.code, "pseudo_pris");
    assert.match(r.corps.message, /déjà pris.*Choisis-en un autre/);
  }
  // Aucun coureur créé pour le second joueur : il peut toujours choisir un autre pseudo.
  assert.equal((await b.appel("GET", "/etat")).corps.code, "sans_joueur");
  assert.equal((await b.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique() }))).statut, 200);
});

test("P2-C2 : un pseudo invalide est refusé avec la règle à suivre", async () => {
  const j = await nouveauCompte();
  for (const pseudo of ["ab", "a".repeat(21), "pas d'espace", ""]) {
    const r = await j.appel("POST", "/joueur", inscription({ pseudo }));
    assert.equal(r.statut, 400, pseudo);
    assert.equal(r.corps.code, "pseudo_invalide");
  }
});
