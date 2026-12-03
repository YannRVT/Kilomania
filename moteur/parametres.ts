// Les paramètres de jeu vivent dans config/parametres.json : le moteur n'a aucune
// constante d'équilibrage en dur. Le type est déduit du fichier par défaut.
export type Parametres = typeof import("../config/parametres.json", { with: { type: "json" } });

export type CategorieCol = "4" | "3" | "2" | "1" | "HC";
export type Emplacement = keyof Parametres["equipement"]["emplacements"];
export const EMPLACEMENTS: readonly Emplacement[] = ["velo", "roues", "casque", "chaussures", "eclairage", "bidon"];
