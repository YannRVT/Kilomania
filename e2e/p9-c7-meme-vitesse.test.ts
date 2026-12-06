// P9-C7 : un coureur homme et une coureuse femme de même niveau, même itinéraire → même vitesse.
import assert from "node:assert/strict";
import { test } from "node:test";
import { iso, nouveauCompte, pseudoUnique, REIMS, T0 } from "./aides.ts";

async function partVersReims(genre: "homme" | "femme") {
  const j = await nouveauCompte();
  const r = await j.appel(
    "POST",
    "/joueur",
    { pseudo: pseudoUnique(), cycliste: { genre, prenom: genre === "homme" ? "Louison" : "Jeannie", maillot: "bleu", velo: "route" }, trancheAge: "18plus", decalageHoraireMin: 120 },
    iso(T0),
  );
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  const a = await j.appel("POST", "/etapes/apercu", { ville: REIMS }, iso(T0));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  const v = await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(T0));
  assert.equal(v.statut, 200, JSON.stringify(v.corps));
  return j;
}

test("P9-C7 : homme et femme de même niveau, même itinéraire, même vitesse", async () => {
  const homme = await partVersReims("homme");
  const femme = await partVersReims("femme");
  for (const h of [0.5, 2, 4]) {
    const t = iso(T0 + h * 3_600_000);
    const [eh, ef] = await Promise.all([homme.appel("GET", "/etat", undefined, t), femme.appel("GET", "/etat", undefined, t)]);
    assert.equal(eh.corps.joueur.cycliste.genre, "homme");
    assert.equal(ef.corps.joueur.cycliste.genre, "femme");
    assert.equal(eh.corps.coureur.niveau, ef.corps.coureur.niveau);
    assert.ok(eh.corps.coureur.vitesseKmh > 0);
    assert.equal(ef.corps.coureur.vitesseKmh, eh.corps.coureur.vitesseKmh, `vitesse à ${h} h`);
    assert.equal(ef.corps.coureur.distanceTotaleM, eh.corps.coureur.distanceTotaleM, `distance à ${h} h`);
  }
});
