// P2-C3 : un joueur ouvre le choix d'étape, il voit uniquement des villes situées entre 5 et 150 km.
import assert from "node:assert/strict";
import { test } from "node:test";
import { distanceM, inscription, nouveauCompte, POINT_ZERO, pseudoUnique } from "./aides.ts";

test("P2-C3 : le choix d'étape ne propose que des villes entre 5 et 150 km", async () => {
  const j = await nouveauCompte();
  await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique() }));
  const r = await j.appel("GET", "/villes");
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  const villes = r.corps.villes as { nom: string; lon: number; lat: number; distanceKm: number }[];
  assert.ok(villes.length > 50, `${villes.length} villes seulement`);
  for (const v of villes) {
    const d = distanceM(POINT_ZERO, v) / 1000;
    assert.ok(d >= 5 && d <= 150, `${v.nom} à ${d.toFixed(1)} km`);
    assert.ok(Math.abs(d - v.distanceKm) < 0.5, `${v.nom} : distance annoncée ${v.distanceKm} km`);
  }
  const noms = new Set(villes.map((v) => v.nom));
  for (const attendue of ["Versailles", "Chartres", "Beauvais"]) assert.ok(noms.has(attendue), `${attendue} absente`);
  for (const exclue of ["Paris", "Le Mans", "Lyon", "Lille"]) assert.ok(!noms.has(exclue), `${exclue} ne devrait pas être proposée`);
});
