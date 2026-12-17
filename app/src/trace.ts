// Géométrie d'affichage : où dessiner le coureur à l'instant présent.
// Aucune formule de jeu : on interpole la chronologie du serveur (distance parcourue toutes les 5 min)
// puis on place cette distance sur le tracé (mêmes distances cumulées que le moteur).
import type { VueEtat } from "../../serveur/jeu.ts";
import type { PointTrace } from "../../serveur/routage.ts";

export type LonLat = [number, number];

/** Point du tracé à `d` mètres du départ ; toujours sur le tracé (bornes comprises). */
export function positionSurTrace(points: PointTrace[], d: number): LonLat {
  if (points.length === 0) return [0, 0];
  for (let i = 0; i < points.length; i++) {
    const b = points[i];
    if (d > b[3]) continue;
    // Plusieurs points à la même distance (traversée en ferry, sans km) : le dernier, sur l'autre rive.
    if (d === b[3] && points[i + 1]?.[3] === b[3]) continue;
    if (i === 0 || d === b[3]) return [b[0], b[1]];
    const a = points[i - 1];
    const f = (d - a[3]) / (b[3] - a[3]);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }
  const z = points[points.length - 1];
  return [z[0], z[1]];
}

/** Tracé déjà parcouru : les points jusqu'à `d`, plus la position exacte. */
export function traceParcourue(points: PointTrace[], d: number): LonLat[] {
  const r: LonLat[] = [];
  for (const q of points) {
    if (q[3] >= d) break;
    r.push([q[0], q[1]]);
  }
  r.push(positionSurTrace(points, d));
  return r.length >= 2 ? r : [r[0], r[0]];
}

/** Trace restant à faire depuis la distance `d` : commence là où `traceParcourue` finit. */
export function traceAVenir(points: PointTrace[], d: number): LonLat[] {
  const r: LonLat[] = [positionSurTrace(points, d)];
  for (const q of points) if (q[3] > d) r.push([q[0], q[1]]);
  return r.length >= 2 ? r : [r[0], r[0]];
}

export interface Instant {
  parcouruM: number;
  energie: number;
  estomac: number;
  vitesseKmh: number;
  statut: string;
}

/** Distance parcourue sur l'étape à l'instant `ms`, interpolée entre deux points de la chronologie. */
export function instant(v: VueEtat, ms: number): Instant {
  const ch = v.chronologie;
  const base: Instant = {
    parcouruM: v.etape?.parcouruM ?? 0,
    energie: v.coureur.energie,
    estomac: v.coureur.estomac,
    vitesseKmh: v.coureur.vitesseKmh,
    statut: v.coureur.statut,
  };
  if (ch.length === 0) return base;
  const t = (i: number) => Date.parse(ch[i].t);
  const point = (p: (typeof ch)[number]): Instant => ({ parcouruM: p.parcouruM, energie: p.energie, estomac: p.estomac, vitesseKmh: p.vitesseKmh, statut: p.statut });
  if (ms <= t(0)) return point(ch[0]);
  for (let i = 1; i < ch.length; i++) {
    if (ms <= t(i)) {
      const f = (ms - t(i - 1)) / (t(i) - t(i - 1));
      const a = ch[i - 1];
      const mix = (x: number, y: number) => x + (y - x) * f;
      return {
        parcouruM: mix(a.parcouruM, ch[i].parcouruM),
        energie: mix(a.energie, ch[i].energie),
        estomac: mix(a.estomac, ch[i].estomac),
        vitesseKmh: a.vitesseKmh,
        statut: a.statut,
      };
    }
  }
  return point(ch[ch.length - 1]);
}

/** Fin de la chronologie : il faut redemander l'état au serveur au-delà. */
export function finChronologie(v: VueEtat): number {
  const ch = v.chronologie;
  return ch.length ? Date.parse(ch[ch.length - 1].t) : 0;
}

/** Position d'un cycliste du peloton à l'instant `ms`, interpolée entre les points de sa trace. */
export function positionAnonyme(trace: { t: string; lon: number; lat: number }[], ms: number): LonLat {
  if (trace.length === 0) return [0, 0];
  const t = (i: number) => Date.parse(trace[i].t);
  if (ms <= t(0)) return [trace[0].lon, trace[0].lat];
  for (let i = 1; i < trace.length; i++) {
    if (ms <= t(i)) {
      const f = (ms - t(i - 1)) / (t(i) - t(i - 1));
      const a = trace[i - 1];
      const b = trace[i];
      return [a.lon + (b.lon - a.lon) * f, a.lat + (b.lat - a.lat) * f];
    }
  }
  const z = trace[trace.length - 1];
  return [z.lon, z.lat];
}

/**
 * Bandeau hors ligne : sans réseau, le coureur continue d'avancer sur la dernière chronologie reçue ;
 * au-delà de sa fin, l'app ne sait plus où il est et invite à se reconnecter.
 */
export function messageHorsLigne(v: VueEtat, ms: number, horsLigne: boolean): string | null {
  if (!horsLigne) return null;
  const fin = finChronologie(v);
  if (fin && ms > fin)
    return `Plus de nouvelles de ton coureur depuis ${formatHeure(new Date(fin).toISOString())} : reconnecte-toi pour le suivre.`;
  return "Pas de réseau : ton coureur continue d'avancer.";
}

/** Unités d'affichage du joueur (réglage du compte) : posées à chaque vue reçue du serveur. */
let unites: "km" | "mi" = "km";
export const reglerUnites = (u: "km" | "mi") => void (unites = u);
const MILE_KM = 1.609344;
/** Distance (km) ou vitesse (km/h) convertie dans les unités du joueur. */
export const enUnites = (km: number) => (unites === "mi" ? km / MILE_KM : km);

/** Distance en mètres → « 12,3 km » ou « 7,6 mi ». */
export const formatKm = (m: number) => `${enUnites(m / 1000).toFixed(1).replace(".", ",")} ${unites}`;
/** Distance arrondie en km → « 42 km » ou « 26 mi ». */
export const formatKmEntiers = (km: number) => `${enUnites(km).toFixed(0)} ${unites}`;
/** Vitesse en km/h → « 25 km/h » ou « 16 mph » (décimales : 0 par défaut). */
export const formatVitesse = (kmh: number, decimales = 0) => `${enUnites(kmh).toFixed(decimales).replace(".", ",")} ${unites === "mi" ? "mph" : "km/h"}`;
export const formatDuree = (min: number) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
};
export const formatHeure = (iso: string) => {
  const d = new Date(iso);
  const jour = d.toDateString() === new Date().toDateString() ? "" : `${d.toLocaleDateString("fr-FR", { weekday: "short" })} `;
  return `${jour}${String(d.getHours()).padStart(2, "0")} h ${String(d.getMinutes()).padStart(2, "0")}`;
};
