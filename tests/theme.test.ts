// Système de design (phase 26) : couleur des jauges et contrastes de la palette (docs/DESIGN.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import { C, couleurEnergie, couleurEstomac, SEUIL_ENERGIE } from "../app/src/theme.ts";

const STATUTS = ["roule", "fringale", "pause", "repos", "nuit", "neige", "arrive"];

test("P26-C5 : énergie turquoise au-dessus de 30 %, ambre en dessous, corail en fringale", () => {
  assert.equal(couleurEnergie(80, "roule"), C.turquoise);
  assert.equal(couleurEnergie(SEUIL_ENERGIE, "roule"), C.turquoise);
  assert.equal(couleurEnergie(29.9, "roule"), C.ambre);
  assert.equal(couleurEnergie(0, "pause"), C.ambre);
  assert.equal(couleurEnergie(0, "fringale"), C.corail);
  assert.equal(couleurEnergie(90, "fringale"), C.corail);
});

test("invariant : la couleur d'énergie ne dépend que de la valeur et du statut, et reste dans les trois couleurs", () => {
  for (const statut of STATUTS)
    for (let e = 0; e <= 100; e += 0.5) {
      const c = couleurEnergie(e, statut);
      assert.equal(c, couleurEnergie(e, statut));
      const attendu = statut === "fringale" ? C.corail : e < SEUIL_ENERGIE ? C.ambre : C.turquoise;
      assert.equal(c, attendu, `${statut} ${e}`);
    }
});

test("estomac : ambre seulement quand il est plein", () => {
  assert.equal(couleurEstomac(0, 100), C.info);
  assert.equal(couleurEstomac(99, 100), C.info);
  assert.equal(couleurEstomac(100, 100), C.ambre);
});

// Contraste WCAG 2.x entre deux couleurs opaques.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contraste = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

test("contrastes : tout texte du panneau et des pages sombres atteint 4,5:1", () => {
  for (const fond of [C.nuit, C.panneauPlein, C.abysse])
    for (const texte of [C.texte, C.texte2, C.texte3, C.turquoise, C.corail, C.ambre, C.or, C.info])
      assert.ok(contraste(texte, fond) >= 4.5, `${texte} sur ${fond} : ${contraste(texte, fond).toFixed(2)}`);
  assert.ok(contraste(C.surTurquoise, C.turquoise) >= 4.5);
  assert.ok(contraste(C.surTurquoise, C.turquoisePresse) >= 4.5);
  for (const texte of [C.texte, C.texte2, C.turquoise]) assert.ok(contraste(texte, C.releve) >= 4.5, `${texte} sur relevé`);
});
