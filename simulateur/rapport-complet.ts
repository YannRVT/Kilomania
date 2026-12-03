// Toutes les simulations d'un rapport, réparties sur les cœurs disponibles :
// les 4 profils pour la graine principale, et actif, acheteur et joueur météo pour
// les graines suivantes, afin de mesurer les écarts sans dépendre de la chance du vent.
import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import type { Parametres } from "../moteur/parametres.ts";
import type { Tache } from "./travailleur.ts";
import { PROFILS, type NomProfil, type ResumeProfil } from "./simulation.ts";

export interface Rapport {
  graine: number;
  jours: number;
  /** Les 4 profils sur la graine principale (le profil actif est prolongé jusqu'au plafond). */
  principal: Record<NomProfil, ResumeProfil>;
  /** Par graine (principale comprise) : actif, acheteur et joueur météo sur `jours` jours. */
  parGraine: { graine: number; resultats: Record<NomProfil, ResumeProfil> }[];
}

const PROFILS_ECARTS: NomProfil[] = ["actif", "acheteur", "meteo"];

export async function simulerRapport(p: Parametres, graine: number, jours: number): Promise<Rapport> {
  const taches: Omit<Tache, "id" | "p">[] = PROFILS.map((profil) => ({
    profil,
    graine,
    jours,
    joursMaxPlafond: profil === "actif" ? p.simulation.joursMaxPlafond : undefined,
  }));
  const graines = Array.from({ length: p.simulation.grainesEcarts }, (_, i) => graine + i);
  for (const g of graines.slice(1)) for (const profil of PROFILS_ECARTS) taches.push({ profil, graine: g, jours });

  const resultats = await executer(taches.map((t, id) => ({ ...t, id, p })));
  const trouver = (profil: NomProfil, g: number) => resultats[taches.findIndex((t) => t.profil === profil && t.graine === g)];
  const principal = Object.fromEntries(PROFILS.map((n) => [n, trouver(n, graine)])) as Record<NomProfil, ResumeProfil>;
  const parGraine = graines.map((g) => ({
    graine: g,
    resultats: Object.fromEntries(
      PROFILS_ECARTS.map((n) => [n, g === graine ? principal[n] : trouver(n, g)]),
    ) as Record<NomProfil, ResumeProfil>,
  }));
  return { graine, jours, principal, parGraine };
}

function executer(taches: Tache[]): Promise<ResumeProfil[]> {
  const n = Math.max(1, Math.min(taches.length, availableParallelism() - 1));
  const resultats: ResumeProfil[] = new Array(taches.length);
  let prochaine = 0;
  let restantes = taches.length;
  return new Promise((resoudre, rejeter) => {
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL("./travailleur.ts", import.meta.url));
      const suivante = () => {
        if (prochaine < taches.length) w.postMessage(taches[prochaine++]);
        else void w.terminate();
      };
      w.on("message", (m: { id: number; resume: ResumeProfil }) => {
        resultats[m.id] = m.resume;
        if (--restantes === 0) resoudre(resultats);
        suivante();
      });
      w.on("error", rejeter);
      suivante();
    }
  });
}
