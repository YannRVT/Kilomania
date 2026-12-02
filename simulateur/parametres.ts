// Chargement des paramètres : config/parametres.json, puis un fichier de surcharge
// éventuel, puis des surcharges ponctuelles « chemin.du.parametre=valeur ».
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Parametres } from "../moteur/parametres.ts";

export const FICHIER_PARAMETRES = fileURLToPath(new URL("../config/parametres.json", import.meta.url));

type Objet = Record<string, unknown>;
const estObjet = (v: unknown): v is Objet => typeof v === "object" && v !== null && !Array.isArray(v);

function fusionner(base: Objet, surcharge: Objet, chemin: string): void {
  for (const [cle, valeur] of Object.entries(surcharge)) {
    const ici = chemin ? `${chemin}.${cle}` : cle;
    if (!(cle in base)) throw new Error(`Paramètre inconnu : ${ici}`);
    if (estObjet(base[cle]) && estObjet(valeur)) fusionner(base[cle] as Objet, valeur, ici);
    else {
      if (typeof base[cle] !== typeof valeur || Array.isArray(base[cle]) !== Array.isArray(valeur))
        throw new Error(`Type invalide pour ${ici} : ${JSON.stringify(valeur)}`);
      base[cle] = valeur;
    }
  }
}

function lireValeur(brut: string): unknown {
  try {
    return JSON.parse(brut);
  } catch {
    return brut;
  }
}

export function chargerParametres(options: { fichier?: string; surcharges?: string[] } = {}): Parametres {
  const p = JSON.parse(readFileSync(FICHIER_PARAMETRES, "utf8")) as Objet;
  if (options.fichier) fusionner(p, JSON.parse(readFileSync(options.fichier, "utf8")) as Objet, "");
  for (const s of options.surcharges ?? []) {
    const i = s.indexOf("=");
    if (i < 0) throw new Error(`Surcharge invalide (attendu chemin=valeur) : ${s}`);
    const chemin = s.slice(0, i).split(".");
    const valeur = lireValeur(s.slice(i + 1));
    let o: Objet = {};
    const racine = o;
    chemin.forEach((cle, k) => {
      if (k === chemin.length - 1) o[cle] = valeur;
      else o = o[cle] = {} as Objet;
    });
    fusionner(p, racine, "");
  }
  return p as unknown as Parametres;
}
