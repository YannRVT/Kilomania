// P2-C1 : un nouveau joueur saisit un pseudo, il voit son coureur sur la carte au point zéro devant Notre-Dame.
import assert from "node:assert/strict";
import { test } from "node:test";
import { distanceM, inscription, nouveauCompte, POINT_ZERO, pseudoUnique } from "./aides.ts";

test("P2-C1 : le coureur d'un nouveau joueur apparaît au point zéro, devant Notre-Dame", async () => {
  const j = await nouveauCompte();
  const avant = await j.appel("GET", "/etat");
  assert.equal(avant.statut, 404);
  assert.equal(avant.corps.code, "sans_joueur");

  const pseudo = pseudoUnique();
  const r = await j.appel("POST", "/joueur", inscription({ pseudo, decalageHoraireMin: 60 }));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.joueur.pseudo, pseudo);
  assert.ok(distanceM(r.corps.coureur.position, POINT_ZERO) < 1, "position au point zéro");
  assert.equal(r.corps.coureur.distanceTotaleM, 0);
  assert.equal(r.corps.etape, null);

  // L'état relu (réouverture de l'app) est le même.
  const relu = await j.appel("GET", "/etat");
  assert.equal(relu.statut, 200);
  assert.ok(distanceM(relu.corps.coureur.position, POINT_ZERO) < 1);
});
