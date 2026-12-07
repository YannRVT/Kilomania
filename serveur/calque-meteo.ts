// Calque météo (phase 17) : une grille de prévisions sur la zone visible, à une échéance de 0 à 48 h.
// Exacte jusqu'à 6 h, en fourchette jusqu'à 24 h, en tendance au-delà (moteur/prevision.ts). Les fronts
// du générateur se déplacent d'heure en heure : l'app les anime en faisant défiler l'échéance.
import { prevoirMeteo, type Prevision } from "../moteur/prevision.ts";
import type { Minute } from "../moteur/types.ts";
import { ErreurJeu, iso, type Jeu } from "./jeu.ts";
import { lambert93 } from "./routage.ts";

export interface CelluleMeteo {
  lon: number;
  lat: number;
  prevision: Prevision;
}

export interface VueCalqueMeteo {
  /** Instant prévu et échéance (heures depuis maintenant). */
  t: string;
  echeanceH: number;
  precision: Prevision["precision"];
  /** Taille d'une cellule en degrés : l'app dessine un carré centré sur chaque point. */
  pasDeg: { lon: number; lat: number };
  cellules: CelluleMeteo[];
}

/** GET /meteo?zone=ouest,sud,est,nord&h=0..48 */
export function calqueMeteo(j: Jeu, zoneBrute: string | null, hBrute: string | null, maintenant: Minute): VueCalqueMeteo {
  const z = (zoneBrute ?? "").split(",").map(Number);
  const [ouest, sud, est, nord] = z;
  const e = j.p.evenements;
  if (z.length !== 4 || z.some((v) => !Number.isFinite(v)) || ouest >= est || sud >= nord || nord > 90 || sud < -90)
    throw new ErreurJeu(400, "zone", "Zone invalide : ouest,sud,est,nord en degrés.");
  const h = Number(hBrute ?? "0");
  if (!Number.isInteger(h) || h < 0 || h > e.horizonH) throw new ErreurJeu(400, "echeance", `Échéance invalide : un nombre d'heures de 0 à ${e.horizonH}.`);
  // Une grille fixe de la zone, limitée à la France entière : au-delà, les cellules seraient plus grandes que les fronts.
  const largeur = Math.min(est - ouest, 14);
  const hauteur = Math.min(nord - sud, 12);
  const { colonnes, lignes } = j.p.calqueMeteo;
  const pas = { lon: largeur / colonnes, lat: hauteur / lignes };
  const centre = [(ouest + est) / 2, (sud + nord) / 2];
  const t = maintenant + h * 60;
  const cellules: CelluleMeteo[] = [];
  for (let i = 0; i < colonnes; i++)
    for (let k = 0; k < lignes; k++) {
      const lon = centre[0] - largeur / 2 + (i + 0.5) * pas.lon;
      const lat = centre[1] - hauteur / 2 + (k + 0.5) * pas.lat;
      const { x, y } = lambert93([lon, lat]);
      const lieu = `${Math.round(lon * 100)}:${Math.round(lat * 100)}`;
      cellules.push({ lon, lat, prevision: prevoirMeteo(j.meteo(x, y, t), lieu, t, maintenant, j.p) });
    }
  return { t: iso(t), echeanceH: h, precision: cellules[0].prevision.precision, pasDeg: pas, cellules };
}
