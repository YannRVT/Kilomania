// Formules du GDD (sections 3.2, 3.3, 3.5, 3.8, 6.1). Fonctions pures.
import type { Parametres } from "./parametres.ts";
import type { NiveauxEquipement } from "./types.ts";

export function vitessePlat(niveau: number, p: Parametres): number {
  return p.vitesse.platNiveau1Kmh + p.vitesse.gainParNiveauKmh * (niveau - 1);
}

export function facteurPente(pente: number, p: Parametres): number {
  return pente >= 0 ? 1 / (1 + p.vitesse.coefMontee * pente) : 1 + p.vitesse.coefDescente * -pente;
}

export function facteurEnergie(energie: number, p: Parametres): number {
  for (const palier of p.vitesse.paliersEnergie) if (energie >= palier.energieMin) return palier.facteur;
  return p.vitesse.paliersEnergie[p.vitesse.paliersEnergie.length - 1].facteur;
}

function palier(valeur: number, seuils: number[]): number {
  let n = 0;
  for (const s of seuils) if (valeur >= s) n++;
  return n;
}

export function palierGrimpeur(colsDistincts: number, p: Parametres): number {
  return palier(colsDistincts, p.profilsCoureur.grimpeur.seuilsCols);
}
export function palierBaroudeur(km: number, p: Parametres): number {
  return palier(km, p.profilsCoureur.baroudeur.seuilsKm);
}
export function palierAventurier(villes: number, p: Parametres): number {
  return palier(villes, p.profilsCoureur.aventurier.seuilsVilles);
}

export function fileMax(villes: number, p: Parametres): number {
  const n = palierAventurier(villes, p);
  return n === 0 ? p.itineraire.fileMax : p.profilsCoureur.aventurier.fileMax[n - 1];
}

const effet = (table: number[] | undefined, niveau: number) => (table && niveau > 0 ? table[niveau - 1] : 0);

/** Bonus de vitesse de l'équipement, en fraction, plafonné. */
export function bonusVitesseEquipement(eq: NiveauxEquipement, pente: number, p: Parametres): number {
  const e = p.equipement.emplacements;
  const seuil = p.vitesse.seuilMonteePct;
  let pct = effet(e.velo.vitessePct, eq.velo);
  if (Math.abs(pente) <= seuil) pct += effet(e.roues.vitessePlatPct, eq.roues);
  if (pente > seuil) pct += effet(e.chaussures.vitesseMonteePct, eq.chaussures);
  return Math.min(pct, p.equipement.plafondVitessePct) / 100;
}

/** Baisse de consommation de l'équipement, en fraction, plafonnée. */
export function baisseConsoEquipement(eq: NiveauxEquipement, p: Parametres): number {
  const e = p.equipement.emplacements;
  const pct = effet(e.casque.consoPct, eq.casque) + effet(e.bidon.consoPct, eq.bidon);
  return Math.min(pct, p.equipement.plafondConsoPct) / 100;
}

export interface ContexteVitesse {
  niveau: number;
  equipement: NiveauxEquipement;
  enForme: boolean;
  energie: number;
  pente: number;
  /** Facteur météo (vent × pluie), déjà borné. */
  facteurMeteo: number;
  obscurite: boolean;
  palierGrimpeur: number;
}

/** Vitesse instantanée en km/h, plafonnée à 52 km/h (55 en descente). */
export function vitesse(c: ContexteVitesse, p: Parametres): number {
  const v = p.vitesse;
  const eclairage = c.equipement.eclairage > 0 && p.equipement.emplacements.eclairage.supprimeObscurite;
  const grimpeur =
    c.pente > v.seuilMonteePct ? effet(p.profilsCoureur.grimpeur.vitesseMonteePct, c.palierGrimpeur) / 100 : 0;
  const brute =
    vitessePlat(c.niveau, p) *
    (1 + bonusVitesseEquipement(c.equipement, c.pente, p)) *
    (c.enForme ? 1 + v.formeBonus : 1) *
    (1 + grimpeur) *
    facteurPente(c.pente, p) *
    facteurEnergie(c.energie, p) *
    c.facteurMeteo *
    (c.obscurite && !eclairage ? v.obscuriteFacteur : 1);
  return Math.min(brute, c.pente < 0 ? v.plafondDescenteKmh : v.plafondPlatKmh);
}

/** Multiplicateur de consommation lié au coureur (niveau, équipement, Baroudeur). */
export function multiplicateurConso(niveau: number, eq: NiveauxEquipement, km: number, p: Parametres): number {
  const baroudeur = effet(p.profilsCoureur.baroudeur.consoPct, palierBaroudeur(km, p)) / 100;
  return (1 - p.energie.baisseConsoParNiveau * (niveau - 1)) * (1 - baisseConsoEquipement(eq, p)) * (1 - baroudeur);
}

/** Énergie consommée par mètre parcouru, en %, avant multiplicateurs. */
export function consoParMetre(pente: number, p: Parametres): number {
  const dplusParM = pente > 0 ? pente / 100 : 0;
  return p.energie.consoParKm / 1000 + (dplusParM * p.energie.consoPar100mDplus) / 100;
}

export function xpCumulee(niveau: number, p: Parametres): number {
  return p.xp.base * Math.pow(niveau - 1, p.xp.exposant);
}

export function niveauPourXp(xp: number, p: Parametres): number {
  let n = 1;
  while (n < p.xp.niveauMax && xpCumulee(n + 1, p) <= xp) n++;
  return n;
}
