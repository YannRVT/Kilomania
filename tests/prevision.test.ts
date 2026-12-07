// Prévision météo à 48 h et événements rares (phase 17).
import assert from "node:assert/strict";
import { test } from "node:test";
import { creerMeteo } from "../moteur/meteo.ts";
import { alertesMeteo, appliquer, nouveauCoureur } from "../moteur/moteur.ts";
import { evenementRare, prevoirMeteo } from "../moteur/prevision.ts";
import type { Segment } from "../moteur/types.ts";
import { contexte, p, T0 } from "./aides.ts";

const meteo = creerMeteo(p.meteo.graineServeur, p);

test("précision selon l'échéance : exacte jusqu'à 6 h, fourchette jusqu'à 24 h, tendance au-delà", () => {
  const m = meteo(650, 6860, T0);
  const a = (h: number) => prevoirMeteo(m, "l", T0 + h * 60, T0, p).precision;
  assert.deepEqual([0, 6, 7, 12, 24, 25, 36, 48].map(a), ["exacte", "exacte", "fourchette", "fourchette", "fourchette", "tendance", "tendance", "tendance"]);
  const douze = prevoirMeteo(m, "l", T0 + 720, T0, p);
  assert.ok("min" in douze.vent && douze.vent.max > douze.vent.min);
  assert.ok("tendance" in prevoirMeteo(m, "l", T0 + 36 * 60, T0, p).vent);
});

test("invariant (P17-C6) : la météo constatée est toujours dans la fourchette annoncée", () => {
  let n = 0;
  for (let k = 0; k < 4000; k++) {
    const x = 100 + ((k * 37) % 1100);
    const y = 6100 + ((k * 53) % 1000);
    const t = T0 + ((k * 97) % (60 * 24 * 60));
    const h = 7 + (k % 42);
    const m = meteo(x, y, t);
    const constate = prevoirMeteo(m, `${x}:${y}`, t, t, p);
    const annonce = prevoirMeteo(m, `${x}:${y}`, t, t - h * 60, p);
    assert.equal(constate.precision, "exacte");
    if (!("kmh" in constate.vent) || !("c" in constate.temperature) || !("min" in annonce.temperature)) throw new Error("forme");
    if ("min" in annonce.vent) {
      n++;
      assert.ok(annonce.vent.min <= constate.vent.kmh && constate.vent.kmh <= annonce.vent.max, JSON.stringify({ annonce, constate }));
    } else {
      const v = constate.vent.kmh;
      const cat = v < p.evenements.ventFaibleKmh ? "faible" : v < p.evenements.ventFortKmh ? "modéré" : "fort";
      // La catégorie se lit sur la valeur non arrondie : on tolère l'arrondi à la frontière.
      assert.ok("tendance" in annonce.vent);
      if (Math.abs(m.ventKmh - p.evenements.ventFaibleKmh) > 0.5 && Math.abs(m.ventKmh - p.evenements.ventFortKmh) > 0.5) assert.equal(annonce.vent.tendance, cat);
    }
    assert.ok(annonce.temperature.min <= constate.temperature.c && constate.temperature.c <= annonce.temperature.max);
    assert.equal(annonce.evenement, constate.evenement);
  }
  assert.ok(n > 1000);
});

test("la fourchette s'élargit avec l'échéance", () => {
  let a = 0;
  let b = 0;
  for (let k = 0; k < 200; k++) {
    const m = meteo(300 + k * 4, 6500, T0);
    const l = (h: number) => {
      const v = prevoirMeteo(m, `${k}`, T0 + h * 60, T0, p).vent;
      return "min" in v ? v.max - v.min : 0;
    };
    a += l(8);
    b += l(22);
  }
  assert.ok(b > a * 1.8, `${a} → ${b}`);
});

test("événements rares : tempête et canicule selon les seuils ; rares dans le générateur", () => {
  assert.equal(evenementRare({ ventKmh: 70, ventVersDeg: 0, pluie: false, temperatureC: 15 }, p), "tempete");
  assert.equal(evenementRare({ ventKmh: 10, ventVersDeg: 0, pluie: false, temperatureC: 33 }, p), "canicule");
  assert.equal(evenementRare({ ventKmh: 20, ventVersDeg: 0, pluie: true, temperatureC: 20 }, p), null);
  let rares = 0;
  let n = 0;
  for (let h = 0; h < 24 * 120; h += 5)
    for (let x = 150; x < 1200; x += 200) {
      n++;
      if (evenementRare(meteo(x, 6700, T0 + h * 60), p)) rares++;
    }
  assert.ok(rares / n < 0.02, `${rares}/${n}`);
});

test("alertes sur l'itinéraire : la première minute de tempête, avec la distance à ce moment", () => {
  const venteux = { ...contexte(), meteo: () => ({ ventKmh: 80, ventVersDeg: 0, pluie: false, temperatureC: 15 }) };
  const segs = Array.from({ length: 200 }, () => ({ longueurM: 100, pente: 0, altitude: 100, x: 600, y: 6800, cap: 0 }) as Segment);
  const e0 = nouveauCoureur(Date.parse("2027-04-06T07:00:00Z") / 60_000, p, 120);
  const e = appliquer({ ...e0, energie: 100 }, { type: "choisirEtape", itineraire: { id: "ventee", segments: segs } }, venteux).etat;
  const a = alertesMeteo(e, 120, venteux);
  assert.deepEqual(a.map((x) => [x.type, x.itineraire]), [["tempete", "ventee"]]);
  assert.ok(a[0].t >= e.t && a[0].t < e.t + 5);
  assert.deepEqual(alertesMeteo(e, 120, contexte()).filter((x) => x.type === "tempete").length <= 1, true);
});
