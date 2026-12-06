// P4-C10 : le joueur change le fuseau horaire de son téléphone, il voit l'heure de coucher suivre l'heure locale.
import assert from "node:assert/strict";
import { test } from "node:test";
import { action, heureParis, inscription, iso, nouveauCompte, pseudoUnique } from "./aides.ts";

test("P4-C10 : passé de Paris à Londres, le coucher de 23 h suit l'heure de Londres", async () => {
  const j = await nouveauCompte();
  await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(heureParis(9)));
  const r = await action(j, { type: "reglerFuseau", decalageMin: 60 }, heureParis(12));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.nuit.decalageHoraireMin, 60);
  assert.equal(r.corps.nuit.coucherMin, 23 * 60, "toujours 23 h, mais à l'heure de Londres");
  // 23 h à Paris = 22 h à Londres : pas encore la nuit. 23 h à Londres = minuit à Paris : la nuit.
  assert.notEqual((await j.appel("GET", "/etat", undefined, iso(heureParis(23, 30)))).corps.coureur.statut, "nuit");
  assert.equal((await j.appel("GET", "/etat", undefined, iso(heureParis(0, 1, 1)))).corps.coureur.statut, "nuit");
  // Un seul changement de fuseau par jour (anti-abus) ; renvoyer le même fuseau ne coûte rien.
  assert.equal((await action(j, { type: "reglerFuseau", decalageMin: 60 }, heureParis(13))).statut, 200);
  const r2 = await action(j, { type: "reglerFuseau", decalageMin: 0 }, heureParis(13));
  assert.equal(r2.statut, 409);
  assert.equal(r2.corps.code, "fuseau_du_jour");
});
