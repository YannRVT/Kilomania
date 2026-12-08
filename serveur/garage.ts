// Garage (phase 21) : les emplacements d'équipement, leur niveau de déblocage, le prochain achat
// et le bonus total face au plafond. Les effets sont calculés par les règles du moteur.

import { EMPLACEMENTS, type Emplacement, type Parametres } from "../moteur/parametres.ts";
import { baisseConsoEquipement, bonusVitesseEquipement } from "../moteur/regles.ts";
import type { EtatCoureur, Minute } from "../moteur/types.ts";
import { charger, type Jeu } from "./jeu.ts";

export const NOMS_EMPLACEMENTS: Record<Emplacement, string> = {
  velo: "Vélo",
  roues: "Roues",
  casque: "Casque et tenue",
  chaussures: "Chaussures et pédales",
  eclairage: "Éclairage",
  bidon: "Bidon",
};

export interface VueObjet {
  emplacement: Emplacement;
  nom: string;
  niveauRequis: number;
  verrouille: boolean;
  /** Niveau d'équipement possédé (0 = rien) et niveau maximal de l'emplacement. */
  niveau: number;
  niveauMax: number;
  /** Ce que l'objet apporte à son niveau actuel (null si rien d'équipé), puis au niveau suivant. */
  effet: string | null;
  effetSuivant: string | null;
  /** Prix du niveau suivant en pignons (null au niveau maximal). */
  prixSuivant: number | null;
}

export interface VueBonus {
  /** Bonus total, déjà plafonné, en %. */
  pct: number;
  plafondPct: number;
  restantPct: number;
}

export interface VueGarage {
  pignons: number;
  niveauCoureur: number;
  objets: VueObjet[];
  bonus: { vitessePlat: VueBonus; vitesseMontee: VueBonus; conso: VueBonus };
}

const pct = (x: number) => `${x.toLocaleString("fr-FR")} %`;

function effet(em: Emplacement, niveau: number, p: Parametres): string | null {
  if (niveau === 0) return null;
  const d = p.equipement.emplacements;
  const i = niveau - 1;
  switch (em) {
    case "velo":
      return `+${pct(d.velo.vitessePct[i])} de vitesse`;
    case "roues":
      return `+${pct(d.roues.vitessePlatPct[i])} de vitesse sur le plat`;
    case "chaussures":
      return `+${pct(d.chaussures.vitesseMonteePct[i])} de vitesse en montée`;
    case "casque":
      return `−${pct(d.casque.consoPct[i])} de consommation`;
    case "bidon":
      return `−${pct(d.bidon.consoPct[i])} de consommation`;
    case "eclairage":
      return "Vitesse normale de nuit";
  }
}

// Pentes représentatives : le plat (roues) et la montée (chaussures) n'ont pas le même plafond atteint.
const PENTE_PLAT = 0;
const PENTE_MONTEE = 6;

function bonus(fraction: number, plafondPct: number): VueBonus {
  const v = Math.round(fraction * 1000) / 10;
  return { pct: v, plafondPct, restantPct: Math.round((plafondPct - v) * 10) / 10 };
}

export function vueGarageDe(e: EtatCoureur, p: Parametres): VueGarage {
  const eq = e.equipement;
  return {
    pignons: e.pignons,
    niveauCoureur: e.niveau,
    objets: EMPLACEMENTS.map((em) => {
      const d = p.equipement.emplacements[em];
      const niveau = eq[em];
      const max = d.prix.length;
      return {
        emplacement: em,
        nom: NOMS_EMPLACEMENTS[em],
        niveauRequis: d.niveauRequis,
        verrouille: e.niveau < d.niveauRequis,
        niveau,
        niveauMax: max,
        effet: effet(em, niveau, p),
        effetSuivant: niveau < max ? effet(em, niveau + 1, p) : null,
        prixSuivant: niveau < max ? d.prix[niveau] : null,
      };
    }),
    bonus: {
      vitessePlat: bonus(bonusVitesseEquipement(eq, PENTE_PLAT, p), p.equipement.plafondVitessePct),
      vitesseMontee: bonus(bonusVitesseEquipement(eq, PENTE_MONTEE, p), p.equipement.plafondVitessePct),
      conso: bonus(baisseConsoEquipement(eq, p), p.equipement.plafondConsoPct),
    },
  };
}

/** GET /garage */
export async function vueGarage(j: Jeu, joueurId: string, t: Minute): Promise<VueGarage> {
  return vueGarageDe((await charger(j, joueurId, t)).coureur.etat, j.p);
}
