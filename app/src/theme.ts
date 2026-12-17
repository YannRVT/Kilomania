// Système de design (docs/DESIGN.md) : palette, polices, tailles, et règles de couleur des jauges.
// Aucun import React Native : les règles sont testées par node --test (tests/theme.test.ts).

export const C = {
  abysse: "#0A2126",
  nuit: "#0E2A30",
  panneau: "rgba(20,56,64,0.92)",
  panneauPlein: "#143840",
  releve: "#1B4650",
  lisere: "rgba(234,246,244,0.12)",
  texte: "#EAF6F4",
  texte2: "#9DBCBF",
  texte3: "#7FA5A9",
  turquoise: "#35E0C2",
  turquoisePresse: "#22B89E",
  surTurquoise: "#06231F",
  ambre: "#F59E2E",
  corail: "#FF6E5D",
  or: "#E6CC85",
  info: "#8FB8C6",
} as const;

/** Familles chargées par expo-font au démarrage (App.tsx). */
export const F = {
  titre: "BarlowCondensed_600SemiBold",
  texte: "DMSans_400Regular",
  texteFort: "DMSans_600SemiBold",
} as const;

export const T = { onglet: 11, aide: 13, texte: 15, fort: 17, bloc: 20, ecran: 24, vitesse: 34, heros: 48 } as const;
export const R = { sm: 8, md: 12, lg: 16, pilule: 9999 } as const;

/** Seuil sous lequel l'énergie passe en ambre (« il faut bientôt agir »). */
export const SEUIL_ENERGIE = 30;

/** Couleur de la jauge d'énergie : ne dépend que de sa valeur et du statut. */
export function couleurEnergie(energie: number, statut: string): string {
  if (statut === "fringale") return C.corail;
  return energie < SEUIL_ENERGIE ? C.ambre : C.turquoise;
}

/** Couleur de la jauge d'estomac : ambre quand il est plein (manger ne passerait plus). */
export function couleurEstomac(estomac: number, capacite: number): string {
  return estomac >= capacite ? C.ambre : C.info;
}
