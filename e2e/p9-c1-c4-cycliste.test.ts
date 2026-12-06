// P9-C1 : homme ou femme, prénom, maillot et vélo choisis à l'inscription, le coureur les porte.
// P9-C4 : un joueur de 15 ans ou plus obtient un compte normal.
import assert from "node:assert/strict";
import { test } from "node:test";
import { distanceM, nouveauCompte, POINT_ZERO, pseudoUnique } from "./aides.ts";

test("P9-C1 : le coureur porte le genre, le prénom, le maillot et le vélo choisis", async () => {
  const j = await nouveauCompte();
  const options = await j.appel("GET", "/inscription");
  assert.equal(options.statut, 200);
  const maillot = options.corps.maillots.at(-1);
  const velo = options.corps.velos.at(-1);
  const cycliste = { genre: "femme", prenom: "Jeannie", maillot: maillot.id, velo: velo.id };

  const r = await j.appel("POST", "/joueur", { pseudo: pseudoUnique(), cycliste, trancheAge: "18plus" });
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.deepEqual(r.corps.joueur.cycliste, cycliste);
  assert.ok(distanceM(r.corps.coureur.position, POINT_ZERO) < 1, "sur la carte, au point zéro");
  // Relu à la réouverture de l'app : mêmes choix.
  assert.deepEqual((await j.appel("GET", "/etat")).corps.joueur.cycliste, cycliste);
});

test("P9-C1 : un choix hors liste est refusé, sans créer de joueur", async () => {
  const j = await nouveauCompte();
  const base = { pseudo: pseudoUnique(), trancheAge: "18plus" };
  const cycliste = { genre: "femme", prenom: "Jeannie", maillot: "rouge", velo: "route" };
  for (const [faux, code] of [
    [{ ...cycliste, genre: "autre" }, "genre"],
    [{ ...cycliste, prenom: "" }, "prenom"],
    [{ ...cycliste, maillot: "arc-en-ciel" }, "maillot"],
    [{ ...cycliste, velo: "tandem" }, "velo"],
  ] as const) {
    const r = await j.appel("POST", "/joueur", { ...base, cycliste: faux });
    assert.equal(r.statut, 400, JSON.stringify(r.corps));
    assert.equal(r.corps.code, code);
  }
  assert.equal((await j.appel("GET", "/etat")).corps.code, "sans_joueur");
});

test("P9-C4 : 15 ans ou plus, compte normal tout de suite", async () => {
  for (const trancheAge of ["15a17", "18plus"]) {
    const j = await nouveauCompte();
    const r = await j.appel("POST", "/joueur", {
      pseudo: pseudoUnique(),
      cycliste: { genre: "homme", prenom: "Bernard", maillot: "jaune", velo: "acier" },
      trancheAge,
    });
    assert.equal(r.statut, 200, JSON.stringify(r.corps));
    assert.equal(r.corps.joueur.compte, "normal", trancheAge);
    assert.equal((await j.appel("GET", "/etat")).statut, 200, "le coureur est là");
  }
});
