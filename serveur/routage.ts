// Calcul d'une étape : le routeur (GraphHopper) ne fournit que la forme du tracé ;
// on découpe en segments de 100 m, on prend l'altitude à l'IGN (RGE ALTI) et on calcule
// nous-mêmes pentes, D+ et montées classées. Tout est ensuite figé en base.
import type { CategorieCol, Parametres } from "../moteur/parametres.ts";
import type { Itineraire, Segment } from "../moteur/types.ts";

export type LonLat = [number, number];
export type Point = { lon: number; lat: number };

const R_TERRE = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function distanceM(a: LonLat, b: LonLat): number {
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R_TERRE * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Cap de a vers b, en degrés (0 = nord, 90 = est). */
export function cap(a: LonLat, b: LonLat): number {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
  const x =
    Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Projection Lambert-93 (RGF93), en km : le repère du moteur. */
export function lambert93(p: LonLat): { x: number; y: number } {
  const e = 0.0818191910428158;
  const n = 0.725607765053267;
  const C = 11754255.426096;
  const Xs = 700000;
  const Ys = 12655612.049876;
  const phi = rad(p[1]);
  const L = Math.log(Math.tan(Math.PI / 4 + phi / 2) * ((1 - e * Math.sin(phi)) / (1 + e * Math.sin(phi))) ** (e / 2));
  const R = C * Math.exp(-n * L);
  const g = n * (rad(p[0]) - rad(3));
  return { x: (Xs + R * Math.sin(g)) / 1000, y: (Ys - R * Math.cos(g)) / 1000 };
}

/**
 * Rééchantillonne une polyligne tous les `pasM` mètres (le dernier morceau est plus court).
 * La somme des longueurs est exactement la longueur de la polyligne.
 */
export function decouper(trace: LonLat[], pasM: number): { points: LonLat[]; longueurs: number[] } {
  const points: LonLat[] = [trace[0]];
  const longueurs: number[] = [];
  let depuisDernier = 0;
  for (let i = 1; i < trace.length; i++) {
    let a = trace[i - 1];
    const b = trace[i];
    let reste = distanceM(a, b);
    while (depuisDernier + reste >= pasM) {
      const f = (pasM - depuisDernier) / reste;
      const c: LonLat = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      reste -= pasM - depuisDernier;
      longueurs.push(pasM);
      points.push(c);
      a = c;
      depuisDernier = 0;
    }
    depuisDernier += reste;
  }
  if (depuisDernier > 1 || longueurs.length === 0) {
    longueurs.push(depuisDernier);
    points.push(trace.at(-1)!);
  } else if (depuisDernier > 0) {
    // Reliquat de moins d'un mètre : on l'ajoute au dernier segment.
    longueurs[longueurs.length - 1] += depuisDernier;
    points[points.length - 1] = trace.at(-1)!;
  }
  return { points, longueurs };
}

/** Lissage léger (médiane sur 3 points) : efface les pics des ponts et des tranchées. */
export function lisser(alt: number[]): number[] {
  return alt.map((v, i) => {
    if (i === 0 || i === alt.length - 1) return v;
    return [alt[i - 1], v, alt[i + 1]].sort((a, b) => a - b)[1];
  });
}

export interface Montee {
  debut: number;
  /** Indice du point au sommet (fin du segment sommet - 1). */
  sommet: number;
  longueurM: number;
  denivele: number;
  pentePct: number;
  categorie: CategorieCol;
}

/** Montées classées : longueur × pente moyenne, au-dessus des seuils de catégorie. */
export function detecterMontees(alt: number[], longueurs: number[], p: Parametres): Montee[] {
  const { penteMinPct, toleranceDescenteM, points } = p.cols;
  const categories = (["HC", "1", "2", "3", "4"] as CategorieCol[]).filter((c) => c in points);
  const cumul = [0];
  for (const l of longueurs) cumul.push(cumul.at(-1)! + l);
  const montees: Montee[] = [];
  let debut = 0;
  let sommet = 0;
  const cloturer = () => {
    const longueurM = cumul[sommet] - cumul[debut];
    const denivele = alt[sommet] - alt[debut];
    if (longueurM > 0 && denivele > 0) {
      const pentePct = (denivele / longueurM) * 100;
      const score = longueurM * pentePct;
      const categorie = categories.find((c) => score >= points[c]);
      if (pentePct >= penteMinPct && categorie) montees.push({ debut, sommet, longueurM, denivele, pentePct, categorie });
    }
  };
  for (let i = 1; i < alt.length; i++) {
    if (alt[i] > alt[sommet]) sommet = i;
    else if (alt[sommet] - alt[i] > toleranceDescenteM) {
      cloturer();
      debut = i;
      sommet = i;
    }
    if (alt[i] <= alt[debut] && sommet === debut) {
      debut = i;
      sommet = i;
    }
  }
  cloturer();
  return montees;
}

export interface ColEtape {
  id: string;
  nom: string;
  categorie: CategorieCol;
  longueurM: number;
  pentePct: number;
  altitude: number;
  /** Distance depuis le départ de l'étape jusqu'au sommet. */
  sommetM: number;
}

/** Point du tracé : longitude, latitude, altitude (m), distance depuis le départ (m, cumul des segments). */
export type PointTrace = [number, number, number, number];

export interface CalculEtape {
  points: PointTrace[];
  distanceM: number;
  dplusM: number;
  itineraire: Itineraire;
  cols: ColEtape[];
}

/** Assemble l'itinéraire du moteur à partir du tracé découpé et des altitudes. */
export function assembler(
  id: string,
  points: LonLat[],
  longueurs: number[],
  altBrutes: number[],
  /** Code de la ville d'arrivée ; null pour un point de la carte (aucun gain de ville). */
  villeArrivee: string | null,
  nomsCols: string[],
  p: Parametres,
): CalculEtape {
  const alt = lisser(altBrutes);
  const montees = detecterMontees(alt, longueurs, p);
  const cumul = [0];
  for (const l of longueurs) cumul.push(cumul.at(-1)! + l);
  const cols: ColEtape[] = montees.map((m, k) => {
    const s = points[m.sommet];
    return {
      id: `col:${s[1].toFixed(3)},${s[0].toFixed(3)}`,
      nom: nomsCols[k] ?? "Côte",
      categorie: m.categorie,
      longueurM: Math.round(m.longueurM),
      pentePct: Math.round(m.pentePct * 10) / 10,
      altitude: Math.round(alt[m.sommet]),
      sommetM: Math.round(cumul[m.sommet]),
    };
  });
  const segments: Segment[] = longueurs.map((longueurM, i) => {
    const { x, y } = lambert93(points[i]);
    const seg: Segment = {
      longueurM,
      pente: ((alt[i + 1] - alt[i]) / longueurM) * 100,
      altitude: alt[i],
      x,
      y,
      cap: cap(points[i], points[i + 1]),
    };
    const k = montees.findIndex((m) => i >= m.debut && i < m.sommet);
    if (k >= 0) {
      seg.col = { id: cols[k].id, categorie: cols[k].categorie };
      if (i === montees[k].sommet - 1) seg.sommet = true;
    }
    return seg;
  });
  if (villeArrivee !== null) segments[segments.length - 1].ville = villeArrivee;
  let dplusM = 0;
  for (let i = 1; i < alt.length; i++) dplusM += Math.max(0, alt[i] - alt[i - 1]);
  return {
    points: points.map((q, i): PointTrace => [round6(q[0]), round6(q[1]), Math.round(alt[i] * 10) / 10, cumul[i]]),
    distanceM: cumul.at(-1)!,
    dplusM,
    itineraire: { id, segments },
    cols,
  };
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

// ---------------------------------------------------------------------------
// Services externes

export class Inaccessible extends Error {}

export interface Trace {
  coordonnees: LonLat[];
  /** Distance entre le point demandé et le point accroché sur la route, en m (départ, arrivée). */
  accroches: [number, number];
}

/**
 * Tracés vélo entre deux points : le plus rapide d'abord, puis jusqu'à `max - 1` alternatives
 * (GraphHopper, routes alternatives sur le graphe contracté).
 */
export async function tracer(urlRouteur: string, depart: Point, arrivee: Point, max = 1): Promise<Trace[]> {
  const url = new URL("/route", urlRouteur);
  url.searchParams.append("point", `${depart.lat},${depart.lon}`);
  url.searchParams.append("point", `${arrivee.lat},${arrivee.lon}`);
  url.searchParams.set("profile", "velo");
  url.searchParams.set("points_encoded", "false");
  url.searchParams.set("instructions", "false");
  url.searchParams.set("calc_points", "true");
  if (max > 1) {
    url.searchParams.set("algorithm", "alternative_route");
    url.searchParams.set("alternative_route.max_paths", String(max));
    url.searchParams.set("alternative_route.max_weight_factor", "1.6");
    url.searchParams.set("alternative_route.max_share_factor", "0.7");
  }
  const r = await fetch(url);
  const corps = (await r.json()) as {
    message?: string;
    paths?: { points: { coordinates: LonLat[] }; snapped_waypoints: { coordinates: LonLat[] } }[];
  };
  if (!r.ok || !corps.paths?.length) {
    if (r.status >= 500 || r.status === 0) throw new Error(`Routeur indisponible : ${corps.message ?? r.status}`);
    throw new Inaccessible(corps.message ?? "Aucun itinéraire à vélo.");
  }
  return corps.paths.map((chemin) => {
    const accroches = chemin.snapped_waypoints.coordinates;
    return {
      coordonnees: chemin.points.coordinates.map((c) => [c[0], c[1]] as LonLat),
      accroches: [
        distanceM([depart.lon, depart.lat], accroches[0]),
        distanceM([arrivee.lon, arrivee.lat], accroches.at(-1)!),
      ] as [number, number],
    };
  });
}

const URL_ALTI = "https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json";
const ALTI_PAR_REQUETE = 4000;

/** Attentes avant chaque nouvel essai : le service IGN a des erreurs passagères (5xx, 429, réseau). */
const ALTI_ATTENTES_MS = [500, 1500];

async function requeteAlti(lot: LonLat[]): Promise<Response> {
  const corps = JSON.stringify({
    lon: lot.map((q) => q[0].toFixed(6)).join("|"),
    lat: lot.map((q) => q[1].toFixed(6)).join("|"),
    resource: "ign_rge_alti_wld",
    delimiter: "|",
    zonly: "true", // l'API refuse les booléens JSON : texte attendu
    measures: "false",
  });
  for (let essai = 0; ; essai++) {
    let r: Response | null = null;
    try {
      r = await fetch(URL_ALTI, { method: "POST", headers: { "content-type": "application/json" }, body: corps });
    } catch (e) {
      if (essai >= ALTI_ATTENTES_MS.length) throw e;
    }
    if (r && (r.ok || (r.status < 500 && r.status !== 429) || essai >= ALTI_ATTENTES_MS.length)) {
      if (!r.ok) throw new Error(`Service d'altitude IGN indisponible (${r.status}).`);
      return r;
    }
    await new Promise((fin) => setTimeout(fin, ALTI_ATTENTES_MS[essai]));
  }
}

/** Altitudes IGN (RGE ALTI) ; les trous (−99999) sont comblés par les voisins. */
export async function altitudes(points: LonLat[]): Promise<number[]> {
  const sortie: number[] = [];
  for (let i = 0; i < points.length; i += ALTI_PAR_REQUETE) {
    const lot = points.slice(i, i + ALTI_PAR_REQUETE);
    const r = await requeteAlti(lot);
    const { elevations } = (await r.json()) as { elevations: number[] };
    if (elevations.length !== lot.length) throw new Error("Réponse d'altitude incomplète.");
    sortie.push(...elevations);
  }
  return combler(sortie);
}

export function combler(alt: number[]): number[] {
  const valide = (v: number) => Number.isFinite(v) && v > -1000;
  const premier = alt.find(valide);
  if (premier === undefined) throw new Error("Aucune altitude disponible sur ce tracé.");
  let dernier = premier;
  return alt.map((v) => (valide(v) ? (dernier = v) : dernier));
}
