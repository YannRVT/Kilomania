// Badges débloqués par le moteur (phase 11) : une seule fois chacun, avec leurs pignons.
import assert from "node:assert/strict";
import { test } from "node:test";
import { nomBadge, nouveauxBadges, progressions, regionDeVille } from "../moteur/badges.ts";
import { appliquer, avancer, nouveauCoureur } from "../moteur/moteur.ts";
import type { EtatCoureur, Itineraire, Segment } from "../moteur/types.ts";
import { contexte, longueEtape, p, T0 } from "./aides.ts";

const calme = { ...contexte(), meteo: () => ({ ventKmh: 0, ventVersDeg: 0, pluie: false, temperatureC: 15 }) };

function coureurFrais(): EtatCoureur {
  const e = nouveauCoureur(T0 + 7 * 60, p, p.simulation.decalageHoraireMin);
  return { ...e, energie: 100, niveau: 50, xp: 1e6 };
}

function rouler(e: EtatCoureur, it: Itineraire, heures: number) {
  const a = appliquer(e, { type: "choisirEtape", itineraire: it }, calme);
  assert.equal(a.refus, undefined);
  return avancer(a.etat, a.etat.t + heures * 60, calme);
}

/** Un col réel (Alpes, près du Galibier) : montée de 2 km à 8 %. */
const COL = "col:45.064,6.408";
function montee(id = COL, km = 2): Segment[] {
  return Array.from({ length: km * 10 }, (_, i) => ({
    longueurM: 100,
    pente: 8,
    altitude: 1500 + i * 8,
    x: 0,
    y: 0,
    cap: 0,
    col: { id, categorie: "HC" as const },
    ...(i === km * 10 - 1 ? { sommet: true } : {}),
  })) as Segment[];
}
const plat = (n: number): Segment[] => Array.from({ length: n }, () => ({ longueurM: 100, pente: 0, altitude: 1000, x: 0, y: 0, cap: 0 }) as Segment);

test("P11-C1 : premier passage d'un col catégorisé : badge de ce col, pignons de sa catégorie", () => {
  const r = rouler(coureurFrais(), { id: "col", segments: [...montee(), ...plat(5)] }, 3);
  const badges = r.evenements.filter((x) => x.type === "badge");
  assert.ok(badges.some((b) => b.id === COL), JSON.stringify(badges));
  const tx = r.transactions.find((t) => t.motif === "badge" && t.detail === COL);
  assert.equal(tx?.montant, p.badges.pignons.col.HC);
  assert.ok(COL in r.etat.badges!);
  // Le col est aussi dans les Alpes et près du Galibier : massif bronze et lieu mythique.
  assert.ok("massif:alpes:1" in r.etat.badges!);
  assert.ok("mythique:galibier" in r.etat.badges!);
});

test("P11-C7 et invariant : repasser un col déjà badgé ne redonne aucun badge", () => {
  const it = { id: "boucle", segments: [...montee(), ...plat(5), ...montee(), ...plat(5), ...montee()] };
  const r = rouler(coureurFrais(), it, 4);
  assert.equal(r.evenements.filter((x) => x.type === "col").length, 3);
  const ids = r.evenements.filter((x) => x.type === "badge").map((x) => (x as { id: string }).id);
  assert.equal(new Set(ids).size, ids.length, "aucun badge en double");
  assert.equal(ids.filter((id) => id === COL).length, 1);
  // Et rien de neuf en reprenant le même état plus tard.
  assert.deepEqual(nouveauxBadges(r.etat, p), []);
});

test("P11-C2 : à 100 km cumulés, le badge du palier 100 km", () => {
  const e = { ...coureurFrais(), distanceM: 99_000 };
  const r = rouler(e, longueEtape(1, 30), 3);
  const b = r.evenements.find((x) => x.type === "badge" && x.id === "km:100");
  assert.ok(b, "badge 100 km");
  assert.equal(r.transactions.find((t) => t.detail === "km:100")?.montant, p.badges.pignons.km[0]);
  assert.equal(nomBadge("km:100", p), "100 km");
  assert.ok(!("km:1000" in r.etat.badges!));
});

test("P11-C6 : 8 849 m de D+ sur un même col en 48 h : Everesting ; pas sur deux cols différents", () => {
  // Montée de 2 km à 8 % = 160 m de D+ : 56 montées font 8 960 m.
  const boucle = (id: string) => Array.from({ length: 56 }, () => [...montee(id), ...plat(1)]).flat();
  const unCol = rouler(coureurFrais(), { id: "everest", segments: boucle(COL) }, 47);
  assert.ok(unCol.etat.dplusM >= 8849, `D+ ${unCol.etat.dplusM}`);
  assert.ok("special:everesting" in unCol.etat.badges!, "Everesting sur un même col");

  const deux = [...boucle("col:44.000,5.000").slice(0, 28 * 21), ...boucle("col:44.100,5.100").slice(0, 28 * 21)];
  const deuxCols = rouler(coureurFrais(), { id: "deux", segments: deux }, 47);
  assert.ok(deuxCols.etat.dplusM >= 8849);
  assert.ok(!("special:everesting" in deuxCols.etat.badges!), "deux cols ne font pas un Everesting");
  // Mais le palier de D+ « Everest » (cumul) est bien là.
  assert.ok("dplus:8849" in deuxCols.etat.badges!);
});

test("région : traverser une ville débloque le badge de sa région ; toutes les préfectures donnent l'or", () => {
  assert.equal(regionDeVille("75056", p), "11");
  assert.equal(regionDeVille("2A004", p), "94");
  const idf = p.badges.regions["11"].prefectures;
  const e = { ...coureurFrais(), villesVisitees: ["75056"] };
  assert.deepEqual(
    nouveauxBadges(e, p).map((b) => b.id),
    ["region:11", "mythique:champs-elysees"],
  );
  const or = nouveauxBadges({ ...e, villesVisitees: [...idf] }, p).map((b) => b.id);
  assert.ok(or.includes("region-or:11"));
});

test("P11-C5 : un nouveau joueur a des premiers badges à viser, sans aucun badge", () => {
  const e = coureurFrais();
  assert.deepEqual(nouveauxBadges(e, p), []);
  const ids = progressions(e, p).map((x) => x.id);
  assert.deepEqual(ids.sort(), ["dplus:8849", "km:100", "premier-col", "premiere-region"]);
});

test("état d'avant la phase 11 : les badges déjà mérités arrivent au premier avancement, une seule fois", () => {
  const ancien: EtatCoureur = { ...coureurFrais(), distanceM: 1_200_000, villesVisitees: ["75056"] };
  delete ancien.badges;
  const r = avancer(ancien, ancien.t + 1, calme);
  const ids = r.evenements.filter((x) => x.type === "badge").map((x) => (x as { id: string }).id);
  assert.deepEqual(ids.sort(), ["km:100", "km:1000", "mythique:champs-elysees", "profil:baroudeur:1", "region:11"]);
  assert.deepEqual(avancer(r.etat, r.etat.t + 60, calme).evenements.filter((x) => x.type === "badge"), []);
});

test("P11-C3 : rouler dans une région sans y arriver en ville suffit à la marquer traversée", () => {
  const segs = plat(20);
  segs[0].region = "11";
  segs[10].region = "32";
  const e = rouler(coureurFrais(), { id: "traversee", segments: segs }, 1).etat;
  assert.deepEqual(e.regionsTraversees, ["11", "32"]);
  assert.equal(e.villesVisitees.length, 0);
  assert.ok(e.badges && "region:11" in e.badges && "region:32" in e.badges, JSON.stringify(e.badges));
});

test("regionDe : un point de la carte donne sa région, la mer aucune", async () => {
  const { regionDe } = await import("../serveur/regions.ts");
  assert.equal(regionDe([2.3488, 48.8534]), "11"); // Notre-Dame
  assert.equal(regionDe([-1.68, 48.11]), "53"); // Rennes
  assert.equal(regionDe([9.15, 42.15]), "94"); // Corse
  assert.equal(regionDe([-6, 46]), null); // Atlantique
});
