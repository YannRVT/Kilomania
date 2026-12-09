// Badges : ce que l'état du coureur mérite, d'après config/parametres.json (section badges).
// Fonctions pures de l'état : le moteur débloque, le serveur et l'app ne font qu'afficher.
// Un badge n'est débloqué qu'une fois : etat.badges garde chaque identifiant débloqué.
import type { Parametres } from "./parametres.ts";
import { palierAventurier, palierBaroudeur, palierGrimpeur } from "./regles.ts";
import type { EtatCoureur, Minute } from "./types.ts";

export type Famille = "col" | "region" | "massif" | "mythique" | "km" | "dplus" | "special" | "profil";

export interface BadgeMerite {
  id: string;
  pignons: number;
}

/** Ce qui reste à faire pour un badge pas encore débloqué. */
export interface Progression {
  id: string;
  nom: string;
  actuel: number;
  cible: number;
  unite: "km" | "m" | "cols" | "préfectures" | "régions";
}

const MIN_PAR_SEMAINE = 7 * 1440;
const METAUX = ["bronze", "argent", "or"] as const;
type B = Parametres["badges"];

/** Position d'un col d'après son identifiant (`col:lat,lon`, voir serveur/routage.ts). */
export function positionCol(id: string): [number, number] | null {
  const m = /^col:(-?[\d.]+),(-?[\d.]+)$/.exec(id);
  return m ? [Number(m[2]), Number(m[1])] : null;
}

function distanceKm([lon1, lat1]: readonly number[], [lon2, lat2]: readonly number[]): number {
  const dx = (lon2 - lon1) * 111.32 * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  const dy = (lat2 - lat1) * 110.57;
  return Math.hypot(dx, dy);
}

const regionsParDepartement = new WeakMap<B, Map<string, string>>();

/** Région (code INSEE) d'une commune, d'après son code INSEE ; null hors métropole. */
export function regionDeVille(code: string, p: Parametres): string | null {
  let m = regionsParDepartement.get(p.badges);
  if (!m) {
    m = new Map();
    for (const [region, r] of Object.entries(p.badges.regions)) for (const d of r.departements) m.set(d, region);
    regionsParDepartement.set(p.badges, m);
  }
  return m.get(code.slice(0, 2)) ?? null;
}

/** Régions traversées en roulant, plus celles des villes visitées (états d'avant le marquage des étapes). */
export function regionsDe(e: EtatCoureur, p: Parametres): Set<string> {
  const r = new Set(e.regionsTraversees ?? []);
  for (const v of e.villesVisitees) {
    const reg = regionDeVille(v, p);
    if (reg) r.add(reg);
  }
  return r;
}

function massifDe(pos: [number, number], p: Parametres): string | null {
  const [lon, lat] = pos;
  const m = p.badges.massifs.find(({ zone: [o, s, e, n] }) => lon >= o && lon <= e && lat >= s && lat <= n);
  return m?.id ?? null;
}

/** D+ monté sur ce col pendant la fenêtre de l'Everesting qui finit à t. */
function deniveleFenetre(heures: [number, number][], t: Minute, p: Parametres): number {
  const debut = Math.floor(t / 60) - p.badges.everestingFenetreH;
  return heures.reduce((a, [h, m]) => (h > debut ? a + m : a), 0);
}

/** Note `metres` de D+ montés sur le col `colId` à la minute e.t (fenêtre glissante de l'Everesting). */
export function noterDenivele(e: EtatCoureur, colId: string, metres: number, p: Parametres) {
  const h = Math.floor(e.t / 60);
  const debut = h - p.badges.everestingFenetreH;
  const everest = (e.everest ??= {});
  for (const [id, heures] of Object.entries(everest)) {
    const gardees = heures.filter(([x]) => x > debut);
    if (gardees.length) everest[id] = gardees;
    else delete everest[id];
  }
  const heures = (everest[colId] ??= []);
  const derniere = heures.at(-1);
  if (derniere?.[0] === h) derniere[1] += metres;
  else heures.push([h, metres]);
}

/** Note le passage au sommet d'un col HC (fenêtre glissante d'une semaine). */
export function noterHC(e: EtatCoureur, colId: string) {
  const recents = (e.hcRecents ??= {});
  for (const [id, t] of Object.entries(recents)) if (e.t - t >= MIN_PAR_SEMAINE) delete recents[id];
  recents[colId] = e.t;
}

/** Tous les badges que l'état mérite, débloqués ou non. */
function merites(e: EtatCoureur, p: Parametres): BadgeMerite[] {
  const b = p.badges;
  const r: BadgeMerite[] = [];
  const cols = Object.keys(e.colsFranchis);
  const villes = new Set(e.villesVisitees);

  // Cols franchis avant la phase 11 : catégorie inconnue, on compte la plus petite.
  for (const id of cols) r.push({ id, pignons: b.pignons.col[e.categoriesCols?.[id] ?? "4"] });

  for (const reg of regionsDe(e, p)) {
    r.push({ id: `region:${reg}`, pignons: b.pignons.region });
    const prefectures = b.regions[reg as keyof B["regions"]].prefectures;
    if (prefectures.every((c) => villes.has(c))) r.push({ id: `region-or:${reg}`, pignons: b.pignons.regionOr });
  }

  const parMassif = new Map<string, number>();
  for (const id of cols) {
    const pos = positionCol(id);
    const m = pos && massifDe(pos, p);
    if (m) parMassif.set(m, (parMassif.get(m) ?? 0) + 1);
  }
  for (const [m, n] of parMassif)
    b.massifSeuilsCols.forEach((seuil, k) => {
      if (n >= seuil) r.push({ id: `massif:${m}:${k + 1}`, pignons: b.pignons.massif[k] });
    });

  for (const l of b.mythiques) {
    const atteint =
      "ville" in l && l.ville
        ? villes.has(l.ville)
        : "col" in l && l.col
          ? cols.some((id) => {
              const pos = positionCol(id);
              return pos !== null && distanceKm(pos, l.col) <= b.rayonMythiqueKm;
            })
          : false;
    if (atteint) r.push({ id: `mythique:${l.id}`, pignons: b.pignons.mythique });
  }

  b.paliersKm.forEach((km, k) => {
    if (e.distanceM >= km * 1000) r.push({ id: `km:${km}`, pignons: b.pignons.km[k] });
  });
  b.paliersDplusM.forEach((m, k) => {
    if (e.dplusM >= m) r.push({ id: `dplus:${m}`, pignons: b.pignons.dplus[k] });
  });

  if (Object.values(e.everest ?? {}).some((h) => deniveleFenetre(h, e.t, p) >= b.everestingM))
    r.push({ id: "special:everesting", pignons: b.pignons.everesting });
  if (hcDeLaSemaine(e) >= b.hcSemaineCols) r.push({ id: "special:hc-semaine", pignons: b.pignons.hcSemaine });
  // Profils (GDD 3.8) : un badge par palier, sans pignons (l'effet du profil est la récompense).
  for (const x of paliersProfils(e, p)) for (let k = 1; k <= x.palier; k++) r.push({ id: `profil:${x.profil}:${k}`, pignons: 0 });
  return r;
}

/** Vrai si un palier de km ou de D+ se trouve entre les deux compteurs (avant exclu, après inclus). */
export function palierFranchi(avantM: number, apresM: number, avantDplus: number, apresDplus: number, p: Parametres): boolean {
  return (
    p.badges.paliersKm.some((km) => avantM < km * 1000 && apresM >= km * 1000) ||
    p.badges.paliersDplusM.some((m) => avantDplus < m && apresDplus >= m)
  );
}

function hcDeLaSemaine(e: EtatCoureur): number {
  return Object.values(e.hcRecents ?? {}).filter((t) => e.t - t < MIN_PAR_SEMAINE).length;
}

export type Profil = "grimpeur" | "baroudeur" | "aventurier";
export const PROFILS: Profil[] = ["grimpeur", "baroudeur", "aventurier"];
export const NOMS_PROFILS: Record<Profil, string> = { grimpeur: "Grimpeur", baroudeur: "Baroudeur", aventurier: "Aventurier" };

/**
 * Palier atteint (0 à 3) de chaque profil et compteur qui le mesure : cols distincts, km, villes découvertes.
 * Ces compteurs ne font que croître : un palier ne se perd jamais.
 */
export function paliersProfils(e: EtatCoureur, p: Parametres): { profil: Profil; palier: number; valeur: number; seuils: number[] }[] {
  const pc = p.profilsCoureur;
  const cols = Object.keys(e.colsFranchis).length;
  const km = e.distanceM / 1000;
  const villes = e.villesVisitees.length;
  return [
    { profil: "grimpeur", palier: palierGrimpeur(cols, p), valeur: cols, seuils: pc.grimpeur.seuilsCols },
    { profil: "baroudeur", palier: palierBaroudeur(km, p), valeur: km, seuils: pc.baroudeur.seuilsKm },
    { profil: "aventurier", palier: palierAventurier(villes, p), valeur: villes, seuils: pc.aventurier.seuilsVilles },
  ];
}

/** Badges mérités et pas encore débloqués. */
export function nouveauxBadges(e: EtatCoureur, p: Parametres): BadgeMerite[] {
  const deja = e.badges ?? {};
  return merites(e, p).filter((x) => !(x.id in deja));
}

export function familleBadge(id: string): Famille {
  const f = id.split(":")[0];
  return f === "region-or" ? "region" : (f as Famille);
}

const nombre = (n: number) => n.toLocaleString("fr-FR").replace(/ | /g, " ");

/** Nom affiché d'un badge. Les cols n'ont pas de nom ici : le serveur le tire de l'étape. */
export function nomBadge(id: string, p: Parametres): string {
  const b = p.badges;
  const [f, x, n] = id.split(":");
  const region = () => b.regions[x as keyof B["regions"]]?.nom ?? x;
  switch (f) {
    case "col":
      return "Col";
    case "region":
      return region();
    case "region-or":
      return `${region()} (or)`;
    case "massif":
      return `${b.massifs.find((m) => m.id === x)?.nom ?? x} ${METAUX[Number(n) - 1]}`;
    case "mythique":
      return b.mythiques.find((m) => m.id === x)?.nom ?? x;
    case "km":
      return `${nombre(Number(x))} km`;
    case "dplus":
      return `${nombre(Number(x))} m de D+`;
    case "profil":
      return `${NOMS_PROFILS[x as Profil]} ${METAUX[Number(n) - 1]}`;
    case "special":
      if (x === "top100") return "Top 100 mondial";
      return x === "everesting" ? "Everesting" : `${b.hcSemaineCols} cols HC en une semaine`;
    default:
      return id;
  }
}

/** Badges à portée, du plus proche au plus lointain (part déjà faite / objectif). */
export function progressions(e: EtatCoureur, p: Parametres): Progression[] {
  const b = p.badges;
  const deja = e.badges ?? {};
  const r: Progression[] = [];
  const ajouter = (id: string, actuel: number, cible: number, unite: Progression["unite"], nom = nomBadge(id, p)) => {
    if (!(id in deja) && actuel < cible) r.push({ id, nom, actuel, cible, unite });
  };

  const km = b.paliersKm.find((x) => !(`km:${x}` in deja));
  if (km !== undefined) ajouter(`km:${km}`, Math.floor(e.distanceM / 1000), km, "km");
  const dplus = b.paliersDplusM.find((x) => !(`dplus:${x}` in deja));
  if (dplus !== undefined) ajouter(`dplus:${dplus}`, Math.floor(e.dplusM), dplus, "m");

  const cols = Object.keys(e.colsFranchis);
  if (cols.length === 0) ajouter("premier-col", 0, 1, "cols", "Premier col");

  const villes = new Set(e.villesVisitees);
  const regions = regionsDe(e, p);
  if (regions.size === 0) ajouter("premiere-region", 0, 1, "régions", "Première région");
  for (const reg of regions) {
    const pref = b.regions[reg as keyof B["regions"]].prefectures;
    ajouter(`region-or:${reg}`, pref.filter((c) => villes.has(c)).length, pref.length, "préfectures");
  }

  const parMassif = new Map<string, number>();
  for (const id of cols) {
    const pos = positionCol(id);
    const m = pos && massifDe(pos, p);
    if (m) parMassif.set(m, (parMassif.get(m) ?? 0) + 1);
  }
  for (const [m, n] of parMassif) {
    const k = b.massifSeuilsCols.findIndex((s) => n < s);
    if (k >= 0) ajouter(`massif:${m}:${k + 1}`, n, b.massifSeuilsCols[k], "cols");
  }

  const meilleur = Math.max(0, ...Object.values(e.everest ?? {}).map((h) => deniveleFenetre(h, e.t, p)));
  if (meilleur > 0) ajouter("special:everesting", Math.floor(meilleur), b.everestingM, "m");
  const hc = hcDeLaSemaine(e);
  if (hc > 0) ajouter("special:hc-semaine", hc, b.hcSemaineCols, "cols");

  return r.sort((a, c) => c.actuel / c.cible - a.actuel / a.cible);
}
