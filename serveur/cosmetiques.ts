// Cosmétiques (phase 22) : maillots, casques, vélos et couleurs de trace achetés en pignons.
// Purement visuels : le moteur les débite et les range dans l'état, mais aucune règle ne les lit.
// L'aperçu de chaque objet est l'apparence du cycliste qui le porterait, calculée comme sur la carte.
import type { Minute } from "../moteur/types.ts";
import { apparence, charger, ErreurJeu, verifier, type Apparence, type Cycliste, type Jeu } from "./jeu.ts";

type Type = "maillot" | "casque" | "velo" | "trace";

export interface VueCosmetique {
  id: string;
  type: Type;
  nom: string;
  couleur: string | null;
  prix: number;
  possede: boolean;
  porte: boolean;
  /** Le cycliste du joueur avec cet objet, avant l'achat. */
  apercu: Apparence;
}

export interface VueCosmetiques {
  pignons: number;
  apparence: Apparence;
  cosmetiques: VueCosmetique[];
}

const porter = (c: Cycliste, type: Type, id: string): Cycliste => ({ ...c, [type]: id });

/** GET /cosmetiques */
export async function vueCosmetiques(j: Jeu, joueurId: string, t: Minute): Promise<VueCosmetiques> {
  const c = await charger(j, joueurId, t);
  const cycliste = c.joueur.cycliste;
  const possedes = c.coureur.etat.cosmetiques ?? [];
  return {
    pignons: c.coureur.etat.pignons,
    apparence: c.joueur.apparence,
    cosmetiques: j.p.cosmetiques.map((x) => {
      const type = x.type as Type;
      return {
        id: x.id,
        type,
        nom: x.nom,
        couleur: x.couleur ?? null,
        prix: x.prix,
        possede: possedes.includes(x.id),
        porte: cycliste?.[type] === x.id,
        apercu: apparence(j, cycliste && porter(cycliste, type, x.id)),
      };
    }),
  };
}

/** POST /cosmetiques/porter { id } : porte un cosmétique acheté (remplace celui du même type). */
export async function porterCosmetique(j: Jeu, joueurId: string, corps: unknown, t: Minute): Promise<VueCosmetiques> {
  const id = typeof corps === "object" && corps !== null ? (corps as { id?: unknown }).id : undefined;
  const def = j.p.cosmetiques.find((x) => x.id === id);
  if (!def) throw new ErreurJeu(400, "cosmetique", "Ce cosmétique n'existe pas.");
  const c = await charger(j, joueurId, t);
  if (!c.coureur.etat.cosmetiques?.includes(def.id)) throw new ErreurJeu(409, "non_possede", "Achète d'abord ce cosmétique.");
  if (!c.joueur.cycliste) throw new ErreurJeu(409, "cycliste", "Crée d'abord ton cycliste.");
  const cycliste = porter(c.joueur.cycliste, def.type as Type, def.id);
  verifier(await j.db.from("joueurs").update({ cycliste }).eq("id", joueurId), "Cosmétique porté");
  return vueCosmetiques(j, joueurId, t);
}
