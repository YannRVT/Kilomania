// P3-C3 : un joueur donne une barre, il voit l'énergie monter progressivement jusqu'à +15 % en 2 h
// et l'estomac de 15 points.
import assert from "node:assert/strict";
import { test } from "node:test";
import { action, coureurEnRoute, iso, jusqua, T0 } from "./aides.ts";

test("P3-C3 : une barre diffuse 15 % d'énergie sur 2 h ; l'estomac prend 15 points tout de suite", async () => {
  // Deux coureurs identiques sur la même route : seul l'un mange une barre.
  const [avec, sans] = [await coureurEnRoute(), await coureurEnRoute()];
  const { t, etat } = await jusqua(avec, T0, (e) => e.coureur.pignons >= 120);
  await action(avec, { type: "acheterRavito", aliment: "barre" }, t);
  const r = (await action(avec, { type: "manger", aliment: "barre" }, t)).corps;
  assert.equal(r.coureur.estomac, 15);
  assert.equal(r.coureur.energie, etat.coureur.energie, "rien d'immédiat : la barre diffuse");
  assert.equal(r.coureur.barreRestante, 15);

  const ecart = async (min: number) => {
    const a = (await avec.appel("GET", "/etat", undefined, iso(t + min * 60_000))).corps.coureur;
    const s = (await sans.appel("GET", "/etat", undefined, iso(t + min * 60_000))).corps.coureur;
    return { gagne: a.energie - s.energie, reste: a.barreRestante };
  };
  const h1 = await ecart(60);
  assert.ok(Math.abs(h1.gagne - 7.5) < 0.3, `+${h1.gagne} % après 1 h`);
  assert.ok(Math.abs(h1.reste - 7.5) < 0.01);
  const h2 = await ecart(120);
  // Un peu moins de 15 % d'écart : le coureur sans barre passe sous 50 % plus tôt, roule moins vite
  // et consomme donc moins par heure. La barre, elle, a bien tout diffusé.
  assert.ok(h2.gagne > 13 && h2.gagne <= 15, `+${h2.gagne} % après 2 h`);
  assert.ok(h2.reste < 1e-6, "toute la barre est diffusée en 2 h");
});
