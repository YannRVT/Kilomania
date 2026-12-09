// Palmarès : badges débloqués, régions traversées (carte de France), collections et prochains badges.
// Tout se déduit de l'état du coureur (moteur/badges.ts) ; seuls les noms de cols viennent du journal.
import { familleBadge, nomBadge, progressions, regionsDe, type Famille } from "../moteur/badges.ts";
import type { Parametres } from "../moteur/parametres.ts";
import type { EtatCoureur, Minute } from "../moteur/types.ts";
import { charger, iso, verifier, type Jeu, type VuePalmares } from "./jeu.ts";

const PROCHAINS = 5;

/** Nombre de badges possibles par famille ; null quand la liste n'est pas finie (cols). */
function totaux(p: Parametres): Record<Famille, number | null> {
  const b = p.badges;
  return {
    col: null,
    region: 2 * Object.keys(b.regions).length,
    massif: b.massifs.length * b.massifSeuilsCols.length,
    mythique: b.mythiques.length,
    km: b.paliersKm.length,
    dplus: b.paliersDplusM.length,
    special: 3,
    profil: 9,
  };
}

const LIBELLES_FAMILLES: Record<Famille, string> = {
  col: "Cols",
  region: "Régions",
  massif: "Massifs",
  mythique: "Lieux mythiques",
  km: "Paliers de km",
  dplus: "Paliers de D+",
  special: "Spéciaux",
  profil: "Profils",
};

/** Régions traversées : code INSEE → « or » si toutes les préfectures sont visitées. */
export function regionsVisitees(e: EtatCoureur, p: Parametres): Record<string, "visitee" | "or"> {
  const r: Record<string, "visitee" | "or"> = {};
  for (const reg of regionsDe(e, p)) r[reg] = e.badges?.[`region-or:${reg}`] !== undefined ? "or" : "visitee";
  return r;
}

/** Badges récents d'un coureur, du plus récent au plus ancien, pour le peloton anonyme. */
export function badgesRecents(e: EtatCoureur, t: Minute, p: Parametres, n = 3): { nom: string }[] {
  const semaine = 7 * 1440;
  return Object.entries(e.badges ?? {})
    .filter(([, quand]) => t - quand < semaine)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([id]) => ({ nom: id.startsWith("col:") ? `Col ${e.categoriesCols?.[id] === "HC" ? "HC" : `de catégorie ${e.categoriesCols?.[id] ?? "4"}`}` : nomBadge(id, p) }));
}

export async function palmares(j: Jeu, joueurId: string, t: Minute): Promise<VuePalmares> {
  const c = await charger(j, joueurId, t);
  const e = c.coureur.etat;
  const debloques = e.badges ?? {};
  const journal = verifier(
    await j.db.from("transactions").select("detail, montant, libelle").eq("coureur_id", c.coureur.id).eq("motif", "badge"),
    "Badges du journal",
  ) as { detail: string; montant: number; libelle: string | null }[];
  const parId = new Map(journal.map((l) => [l.detail, l]));

  const badges = Object.entries(debloques)
    .sort((a, b) => b[1] - a[1])
    .map(([id, quand]) => ({
      id,
      famille: familleBadge(id),
      nom: parId.get(id)?.libelle ?? nomBadge(id, j.p),
      pignons: parId.get(id)?.montant ?? 0,
      le: iso(quand),
    }));

  const tot = totaux(j.p);
  const collections = (Object.keys(LIBELLES_FAMILLES) as Famille[]).map((f) => ({
    famille: f,
    nom: LIBELLES_FAMILLES[f],
    obtenus: badges.filter((b) => b.famille === f).length,
    total: tot[f],
  }));

  return {
    badges,
    regions: regionsVisitees(e, j.p),
    collections,
    prochains: progressions(e, j.p).slice(0, PROCHAINS),
  };
}
