// Profils de coureur (phase 18) : Grimpeur, Baroudeur, Aventurier, gagnés en roulant (jamais vendus),
// trois paliers chacun. L'effet est appliqué par le moteur ; ici, la vue et le maillot qu'ils débloquent.
import { NOMS_PROFILS, paliersProfils, type Profil } from "../moteur/badges.ts";
import type { Parametres } from "../moteur/parametres.ts";
import type { EtatCoureur } from "../moteur/types.ts";
import { ErreurJeu, verifier, type Cycliste, type Jeu } from "./jeu.ts";

export interface VueProfilCoureur {
  id: Profil;
  nom: string;
  /** Palier atteint, 0 à 3. */
  palier: number;
  /** Effet du palier atteint (« +3 % de vitesse en montée ») ; null au palier 0. */
  effet: string | null;
  /** Mesure du profil : « 12 cols », « 1 250 km », « 30 villes ». */
  valeur: number;
  unite: string;
  /** Prochain palier : seuil à atteindre et son effet ; null au palier 3. */
  suivant: { palier: number; seuil: number; effet: string } | null;
  maillot: { id: string; nom: string; couleur: string; debloque: boolean };
}

function effet(profil: Profil, palier: number, p: Parametres): string {
  const pc = p.profilsCoureur;
  if (profil === "grimpeur") return `+${pc.grimpeur.vitesseMonteePct[palier - 1]} % de vitesse en montée`;
  if (profil === "baroudeur") return `−${pc.baroudeur.consoPct[palier - 1]} % de consommation d'énergie`;
  return `${pc.aventurier.fileMax[palier - 1]} étapes en file`;
}

const UNITES: Record<Profil, string> = { grimpeur: "cols", baroudeur: "km", aventurier: "villes" };

export function vueProfils(e: EtatCoureur, p: Parametres): VueProfilCoureur[] {
  return paliersProfils(e, p).map((x) => ({
    id: x.profil,
    nom: NOMS_PROFILS[x.profil],
    palier: x.palier,
    effet: x.palier > 0 ? effet(x.profil, x.palier, p) : null,
    valeur: Math.floor(x.valeur),
    unite: UNITES[x.profil],
    suivant: x.palier < x.seuils.length ? { palier: x.palier + 1, seuil: x.seuils[x.palier], effet: effet(x.profil, x.palier + 1, p) } : null,
    maillot: { ...p.profilsCoureur[x.profil].maillot, debloque: x.palier >= 1 },
  }));
}

/** Maillots que le joueur peut porter : ceux de l'inscription, ceux des profils débloqués et ceux achetés. */
export function maillotsPortables(e: EtatCoureur, p: Parametres): { id: string; nom: string; couleur: string }[] {
  const profils = vueProfils(e, p).flatMap((x) => (x.maillot.debloque ? [{ id: x.maillot.id, nom: x.maillot.nom, couleur: x.maillot.couleur }] : []));
  const achetes = p.cosmetiques.flatMap((x) => (x.type === "maillot" && x.couleur && e.cosmetiques?.includes(x.id) ? [{ id: x.id, nom: x.nom, couleur: x.couleur }] : []));
  return [...p.inscription.maillots, ...profils, ...achetes];
}

/** POST /maillot { maillot } : le maillot du cycliste, choisi parmi les portables. */
export async function changerMaillot(j: Jeu, joueurId: string, corps: unknown, e: EtatCoureur, cycliste: Cycliste | null) {
  const maillot = typeof corps === "object" && corps !== null ? (corps as { maillot?: unknown }).maillot : undefined;
  if (typeof maillot !== "string" || !maillotsPortables(e, j.p).some((m) => m.id === maillot))
    throw new ErreurJeu(400, "maillot", "Ce maillot n'est pas disponible : les maillots de profil se gagnent en roulant, les autres s'achètent.");
  if (!cycliste) throw new ErreurJeu(409, "cycliste", "Crée d'abord ton cycliste.");
  verifier(await j.db.from("joueurs").update({ cycliste: { ...cycliste, maillot } }).eq("id", joueurId), "Maillot");
}
