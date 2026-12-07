// Première semaine : objectifs proches de Paris (jours 1 à 7), proposition d'une grande direction
// (jours 2 à 4), puis cap vers cette direction dans le choix d'étape jusqu'à l'arrivée.
// Paramètres : config/parametres.json, section premiereSemaine.
import { jourLocal } from "../moteur/moteur.ts";
import type { EtatCoureur, Minute } from "../moteur/types.ts";
import { charger, coordVille, ErreurJeu, type Charge, type Jeu, type VueMisesEnAvant } from "./jeu.ts";
import { distanceM, type Point } from "./routage.ts";

type Ville = { code: string; nom: string; population: number; lon: number; lat: number; distanceKm: number };

/** Jour du joueur : 1 le jour de la création du coureur (jour local). */
export function jourDuJoueur(e: EtatCoureur, t: Minute): number {
  return jourLocal(t, e.decalageHoraireMin) - jourLocal(e.debut ?? t, e.decalageHoraireMin) + 1;
}

const km = (a: Point, b: Point) => Math.round(distanceM([a.lon, a.lat], [b.lon, b.lat]) / 100) / 10;

/** Ce que le choix d'étape met en avant : objectifs proches, proposition de directions, cap. */
export async function misesEnAvant(j: Jeu, c: Charge, t: Minute, depart: Point, villes: Ville[]): Promise<VueMisesEnAvant> {
  const ps = j.p.premiereSemaine;
  const jour = jourDuJoueur(c.coureur.etat, t);
  const ou = async (x: { ville: string; lon?: number; lat?: number }): Promise<Point> =>
    x.lon !== undefined && x.lat !== undefined ? { lon: x.lon, lat: x.lat } : coordVille(j, x.ville);

  const objectifs =
    jour <= ps.objectifsJours
      ? await Promise.all(
          ps.objectifs.map(async (o) => {
            const p = await ou(o);
            // Un objectif-point (sans ville propre) se choisit par son identifiant ; les autres par leur ville.
            const destination = "lon" in o ? { objectif: o.id } : { ville: o.ville };
            return { id: o.id, nom: o.nom, texte: o.texte, distanceKm: km(depart, p), destination };
          }),
        )
      : [];

  const [de, a] = ps.directionJours;
  const choisie = ps.directions.find((d) => d.id === c.joueur.direction) ?? null;
  const directions =
    !choisie && jour >= de && jour <= a
      ? await Promise.all(ps.directions.map(async (d) => ({ id: d.id, nom: d.nom, texte: d.texte, distanceKm: km(depart, await coordVille(j, d.ville)) })))
      : [];

  let direction: VueMisesEnAvant["direction"] = null;
  if (choisie) {
    const but = await coordVille(j, choisie.ville);
    const atteinte = c.coureur.etat.villesVisitees.includes(choisie.ville);
    const reste = km(depart, but);
    // Les villes de la liste qui rapprochent le plus du but (la ville du but en tête si elle est à portée).
    const cap = atteinte
      ? []
      : villes
          .map((v) => ({ v, reste: km(v, but) }))
          .filter((x) => x.reste < reste)
          .sort((x, y) => x.reste - y.reste)
          .slice(0, ps.capSuggestions)
          .map((x) => x.v.code);
    direction = { id: choisie.id, nom: choisie.nom, texte: choisie.texte, distanceKm: reste, atteinte, cap };
  }
  return { jour, objectifs, directions, direction };
}

/** POST /direction : choix de la première grande direction, une fois, pendant la proposition. */
export async function choisirDirection(j: Jeu, joueurId: string, corps: unknown, t: Minute) {
  const id = (corps as { direction?: unknown } | null)?.direction;
  const ps = j.p.premiereSemaine;
  const d = ps.directions.find((x) => x.id === id);
  if (!d) throw new ErreurJeu(400, "direction", `Direction inconnue : choisis parmi ${ps.directions.map((x) => x.nom).join(", ")}.`);
  const c: Charge = await charger(j, joueurId, t);
  if (c.joueur.direction) throw new ErreurJeu(409, "direction_choisie", "Ta direction est déjà choisie.");
  const jour = jourDuJoueur(c.coureur.etat, t);
  const [de, a] = ps.directionJours;
  if (jour < de || jour > a) throw new ErreurJeu(409, "direction_hors_delai", `Le choix de la direction se fait entre le jour ${de} et le jour ${a}.`);
  const r = await j.db.from("joueurs").update({ direction: d.id }).eq("id", joueurId);
  if (r.error) throw new Error(`Choix de la direction : ${r.error.message}`);
  return { direction: d.id };
}
