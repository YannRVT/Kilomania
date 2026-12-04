// Générateur météo déterministe : un vent dominant qui varie lentement, plus des fronts
// qui naissent chaque jour et se déplacent d'une zone à l'autre. Même graine, même météo.
// Toutes les valeurs sont figées par zone (zoneKm × zoneKm) et par heure : tous les
// coureurs d'une même zone ont la même météo à la même heure.
import { alea, bruit1D, bruit2D, entre, hacher } from "./alea.ts";
import type { Parametres } from "./parametres.ts";

export interface Meteo {
  ventKmh: number;
  /** Direction vers laquelle souffle le vent, en degrés (0 = nord, 90 = est). */
  ventVersDeg: number;
  pluie: boolean;
  temperatureC: number;
}

export type SourceMeteo = (xKm: number, yKm: number, tMin: number) => Meteo;

const RAD = Math.PI / 180;
const MS_PAR_MIN = 60_000;

interface Front {
  qx: number;
  qy: number;
  naissanceH: number;
  dureeH: number;
  rayonKm: number;
  vx: number;
  vy: number;
  pluvieux: boolean;
}

export function creerMeteo(graine: number, p: Parametres): SourceMeteo {
  const m = p.meteo;
  const cache = new Map<string, Meteo>();

  const ventDominant = (h: number) => {
    const dir = m.ventDominantVersDeg + m.ventDominantEcartDeg * bruit1D(hacher(graine, "dir"), h / 12);
    const kmh = entre((bruit1D(hacher(graine, "force"), h / 9) + 1) / 2, m.ventDominantKmh);
    return { dir, kmh };
  };

  // Les fronts nés le jour d sont décrits dans un repère qui glisse à la vitesse V_d.
  const vitesseJour = (d: number) => {
    const dir = m.ventDominantVersDeg + m.ventDominantEcartDeg * (alea(graine, "vj", d) * 2 - 1);
    const v = entre(alea(graine, "vjv", d), m.frontVitesseKmh);
    return { vx: v * Math.sin(dir * RAD), vy: v * Math.cos(dir * RAD), dir };
  };

  const frontsCellule = (d: number, cx: number, cy: number, dirJour: number): Front[] => {
    const [nMin, nMax] = m.frontsParCelluleParJour;
    const n = nMin + Math.floor(alea(graine, "nf", d, cx, cy) * (nMax - nMin + 1));
    const fronts: Front[] = [];
    for (let k = 0; k < n; k++) {
      const u = (s: string) => alea(graine, "f", s, d, cx, cy, k);
      const dir = dirJour + 40 * (u("dir") * 2 - 1);
      const force = entre(u("force"), m.frontVentKmh);
      fronts.push({
        qx: (cx + u("x")) * m.cellFrontsKm,
        qy: (cy + u("y")) * m.cellFrontsKm,
        naissanceH: d * 24 + u("t") * 24,
        dureeH: entre(u("duree"), m.frontDureeH),
        rayonKm: entre(u("rayon"), m.frontRayonKm),
        vx: force * Math.sin(dir * RAD),
        vy: force * Math.cos(dir * RAD),
        pluvieux: u("pluie") < m.frontPluie,
      });
    }
    return fronts;
  };

  const calculer = (x: number, y: number, h: number): Meteo => {
    const dom = ventDominant(h);
    let vx = dom.kmh * Math.sin(dom.dir * RAD);
    let vy = dom.kmh * Math.cos(dom.dir * RAD);
    let pluie = false;
    const jour = Math.floor(h / 24);
    const dureeMax = m.frontDureeH[1];
    for (let d = jour - Math.ceil(dureeMax / 24); d <= jour; d++) {
      const vj = vitesseJour(d);
      const ecouleH = h - d * 24;
      const fx = x - vj.vx * ecouleH;
      const fy = y - vj.vy * ecouleH;
      const cx0 = Math.floor(fx / m.cellFrontsKm);
      const cy0 = Math.floor(fy / m.cellFrontsKm);
      for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
        for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) {
          for (const f of frontsCellule(d, cx, cy, vj.dir)) {
            const age = h - f.naissanceH;
            if (age < 0 || age > f.dureeH) continue;
            const enveloppe = Math.sin((Math.PI * age) / f.dureeH);
            const dist2 = (fx - f.qx) ** 2 + (fy - f.qy) ** 2;
            const g = enveloppe * Math.exp(-dist2 / (f.rayonKm * f.rayonKm));
            vx += g * f.vx;
            vy += g * f.vy;
            if (f.pluvieux && g > 0.45) pluie = true;
          }
        }
      }
    }
    // Température : saison, heure du jour, bruit lent dans le temps et l'espace.
    const date = new Date(h * 60 * MS_PAR_MIN);
    const debutAnnee = Date.UTC(date.getUTCFullYear(), 0, 1);
    const jourAnnee = (date.getTime() - debutAnnee) / (24 * 60 * MS_PAR_MIN);
    const heure = (h + 1) % 24;
    const temperatureC =
      m.temperatureMoyenneC +
      m.temperatureAmplitudeSaisonC * Math.sin((2 * Math.PI * (jourAnnee - 105)) / 365) +
      m.temperatureAmplitudeJourC * Math.sin((2 * Math.PI * (heure - 9)) / 24) +
      m.temperatureBruitC * bruit1D(hacher(graine, "temp"), h / 36) +
      3 * bruit2D(hacher(graine, "tempxy"), x / 300, y / 300);
    const ventKmh = Math.hypot(vx, vy);
    const ventVersDeg = ((Math.atan2(vx, vy) / RAD) % 360 + 360) % 360;
    return { ventKmh, ventVersDeg, pluie, temperatureC };
  };

  return (xKm, yKm, tMin) => {
    const ix = Math.floor(xKm / m.zoneKm);
    const iy = Math.floor(yKm / m.zoneKm);
    const h = Math.floor(tMin / 60);
    const cle = `${ix},${iy},${h}`;
    let r = cache.get(cle);
    if (!r) {
      if (cache.size > 500_000) cache.clear();
      r = calculer((ix + 0.5) * m.zoneKm, (iy + 0.5) * m.zoneKm, h);
      cache.set(cle, r);
    }
    return r;
  };
}

/** Composante du vent dans le sens de la marche (positive = vent de dos), en km/h. */
export function ventDeDos(meteo: Meteo, capDeg: number): number {
  return meteo.ventKmh * Math.cos((meteo.ventVersDeg - capDeg) * RAD);
}

/** Facteur de vitesse dû au vent, borné entre ventFacteurMin et ventFacteurMax. */
export function facteurVent(meteo: Meteo, capDeg: number, p: Parametres): number {
  const f = 1 + p.meteo.kVent * ventDeDos(meteo, capDeg);
  return Math.min(p.meteo.ventFacteurMax, Math.max(p.meteo.ventFacteurMin, f));
}

/** Facteur météo complet sur la vitesse (vent et pluie). */
export function facteurMeteo(meteo: Meteo, capDeg: number, p: Parametres): number {
  return facteurVent(meteo, capDeg, p) * (meteo.pluie ? p.meteo.pluieFacteur : 1);
}

/** Il neige à cette altitude : pluie et température, corrigée de l'altitude, sous le seuil de neige. */
export function neigeA(meteo: Meteo, altitudeM: number, p: Parametres): boolean {
  const t = meteo.temperatureC - (p.meteo.gradientTemperatureCParKm * altitudeM) / 1000;
  return meteo.pluie && t <= p.meteo.neigeTemperatureMaxC;
}

/**
 * Col fermé par la neige à la minute t : sommet au-dessus de neigeAltitudeMinM, et il a neigé
 * pendant l'heure en cours ou l'une des neigeFermetureH heures pleines précédentes (la météo est
 * figée par heure). Fonction de la météo seule : même col, même heure, même réponse pour tous.
 */
export function colFerme(meteo: SourceMeteo, xKm: number, yKm: number, altitudeM: number, t: number, p: Parametres): boolean {
  if (altitudeM < p.meteo.neigeAltitudeMinM) return false;
  const h = Math.floor(t / 60);
  for (let k = 0; k <= p.meteo.neigeFermetureH; k++) if (neigeA(meteo(xKm, yKm, (h - k) * 60), altitudeM, p)) return true;
  return false;
}
