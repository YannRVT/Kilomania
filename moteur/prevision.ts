// Prévision météo à 48 h (phase 17) : exacte jusqu'à 6 h, en fourchette jusqu'à 24 h, en tendance au-delà.
// Le générateur étant déterministe, la prévision part de la météo qui sera constatée : la fourchette
// l'entoure toujours (invariant), et s'élargit avec l'échéance. Événements rares : tempête et canicule.
import { hacher } from "./alea.ts";
import type { Meteo } from "./meteo.ts";
import type { Parametres } from "./parametres.ts";
import type { Minute } from "./types.ts";

export type Precision = "exacte" | "fourchette" | "tendance";

export interface Prevision {
  precision: Precision;
  /** Direction vers laquelle souffle le vent (degrés), arrondie à 45° au-delà de l'exacte. */
  ventVersDeg: number;
  /** Exacte : vent constaté ; fourchette : bornes en km/h ; tendance : catégorie. */
  vent: { kmh: number } | { min: number; max: number } | { tendance: "faible" | "modéré" | "fort" };
  /** Exacte : pluie ou non ; au-delà : risque de pluie en % (arrondi à 10). */
  pluie: { oui: boolean } | { risquePct: number };
  temperature: { c: number } | { min: number; max: number };
  /** Événement rare prévu (tempête, canicule) ; null sinon. */
  evenement: EvenementRare | null;
}

export type EvenementRare = "tempete" | "canicule";

export function evenementRare(m: Meteo, p: Parametres): EvenementRare | null {
  if (m.ventKmh >= p.evenements.tempeteVentKmh) return "tempete";
  if (m.temperatureC >= p.evenements.caniculeC) return "canicule";
  return null;
}

export function precisionA(echeanceMin: number, p: Parametres): Precision {
  if (echeanceMin <= p.evenements.exacteH * 60) return "exacte";
  return echeanceMin <= p.evenements.fourchetteH * 60 ? "fourchette" : "tendance";
}

/** Part (0 à 1) de la largeur placée sous la valeur : déterministe par lieu et par heure, pour que la valeur ne soit pas toujours au milieu. */
const part = (graine: string) => (hacher(graine) % 1000) / 999;

/** Fourchette [min, max] qui contient `v`, de largeur ≈ `largeur`, bornes arrondies vers l'extérieur au pas. */
function fourchette(v: number, largeur: number, pas: number, graine: string, plancher = -Infinity): { min: number; max: number } {
  const u = part(graine);
  const min = Math.max(plancher, Math.floor((v - u * largeur) / pas) * pas);
  const max = Math.ceil((v + (1 - u) * largeur) / pas) * pas;
  return { min, max: Math.max(max, min + pas) };
}

/**
 * Prévision, vue depuis `maintenant`, de la météo `m` (celle qui sera constatée à `t` au lieu `lieu`).
 * L'échéance fixe la précision ; la largeur des fourchettes croît avec elle.
 */
export function prevoirMeteo(m: Meteo, lieu: string, t: Minute, maintenant: Minute, p: Parametres): Prevision {
  const echeanceMin = Math.max(0, t - maintenant);
  const precision = precisionA(echeanceMin, p);
  const evenement = evenementRare(m, p);
  if (precision === "exacte")
    return {
      precision,
      ventVersDeg: Math.round(m.ventVersDeg) % 360,
      vent: { kmh: Math.round(m.ventKmh) },
      pluie: { oui: m.pluie },
      temperature: { c: Math.round(m.temperatureC) },
      evenement,
    };
  const h = echeanceMin / 60;
  const e = p.evenements;
  const graine = `${lieu}:${Math.floor(t / 60)}`;
  const ventVersDeg = (Math.round(m.ventVersDeg / 45) * 45) % 360;
  // Risque de pluie : élevé quand il pleuvra, faible sinon ; jamais 0 ni 100 (une prévision reste une prévision).
  const flou = Math.min(1, h / e.fourchetteH);
  const risque = m.pluie ? 90 - 30 * flou * part(`${graine}:p`) : 10 + 30 * flou * part(`${graine}:p`);
  const pluie = { risquePct: Math.round(risque / 10) * 10 };
  if (precision === "fourchette")
    return {
      precision,
      ventVersDeg,
      vent: fourchette(m.ventKmh, e.ventLargeurKmhParH * h, 5, `${graine}:v`, 0),
      pluie,
      temperature: fourchette(m.temperatureC, e.temperatureLargeurCParH * h, 1, `${graine}:t`),
      evenement,
    };
  const tendance = m.ventKmh < e.ventFaibleKmh ? "faible" : m.ventKmh < e.ventFortKmh ? "modéré" : "fort";
  return {
    precision,
    ventVersDeg,
    vent: { tendance },
    pluie,
    temperature: fourchette(m.temperatureC, e.temperatureLargeurCParH * h, 1, `${graine}:t`),
    evenement,
  };
}
