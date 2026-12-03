// Fil de calcul : simule un profil pour une graine et renvoie son résumé jour par jour.
import { parentPort } from "node:worker_threads";
import type { Parametres } from "../moteur/parametres.ts";
import { simulerProfil, type NomProfil } from "./simulation.ts";

export interface Tache {
  id: number;
  profil: NomProfil;
  graine: number;
  jours: number;
  joursMaxPlafond?: number;
  p: Parametres;
}

parentPort!.on("message", (t: Tache) => {
  const r = simulerProfil(t.profil, t.p, { graine: t.graine, jours: t.jours, joursMaxPlafond: t.joursMaxPlafond });
  parentPort!.postMessage({
    id: t.id,
    resume: {
      profil: r.profil,
      jours: r.jours,
      premierEquipementJour: r.premierEquipementJour,
      plafondJour: r.plafondJour,
    },
  });
});
