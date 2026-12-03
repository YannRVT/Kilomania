import { creerMeteo } from "../moteur/meteo.ts";
import type { Contexte } from "../moteur/moteur.ts";
import type { Itineraire } from "../moteur/types.ts";
import { creerMonde } from "../simulateur/monde.ts";
import { chargerParametres } from "../simulateur/parametres.ts";
import { debutSimulation } from "../simulateur/simulation.ts";

export const p = chargerParametres();
export const T0 = debutSimulation(p);

export function contexte(graine = 1): Contexte {
  return { p, meteo: creerMeteo(graine, p) };
}

/** Une longue étape synthétique (avec cols et villes) pour faire rouler un coureur. */
export function longueEtape(graine = 1, km = 150): Itineraire {
  return creerMonde(graine, p).etape("test", { x: 0, y: 0, cap: 90 }, 90, km);
}
