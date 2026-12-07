// Classements amis, pays et monde (phase 15) : km ou D+ de la semaine en cours ou de la précédente.
// Prestige seulement, sans pignons ; badge « Top 100 mondial » en fin de semaine. Les comptes « jeune »
// n'apparaissent ni au classement pays ni au classement monde (seulement chez leurs amis).
import { accorderBadge, totauxDeSemaine } from "../moteur/moteur.ts";
import { idSemaine, semaineDe } from "../moteur/semaine.ts";
import type { EtatCoureur, Minute } from "../moteur/types.ts";
import { idsAmis } from "./amis.ts";
import { avancerCoureurs, charger, ecrireCoureur, ErreurJeu, iso, position, verifier, type Jeu, type LigneCoureur } from "./jeu.ts";

export type Portee = "amis" | "pays" | "monde";
export type Mesure = "km" | "dplus";

export interface LigneClassement {
  rang: number;
  pseudo: string;
  /** Km arrondis au dixième, ou mètres de D+. */
  valeur: number;
  moi: boolean;
}

export interface VueClassement {
  portee: Portee;
  mesure: Mesure;
  semaine: { debut: string; fin: string; courante: boolean };
  /** Pays du classement pays (code ISO), null sinon. */
  pays: string | null;
  lignes: LigneClassement[];
  /** Le joueur, même hors du top affiché ; null s'il n'a pas roulé ou n'y figure pas. */
  moi: { rang: number; valeur: number } | null;
  /** Compte « jeune » : absent des classements pays et monde. */
  exclu: boolean;
  total: number;
}

const BADGE_TOP = "special:top100";

const arrondi = (mesure: Mesure, v: number) => (mesure === "km" ? Math.round(v * 10) / 10 : Math.round(v));

/** Lundi (date) d'une semaine → bornes en minutes. */
const bornes = (date: string) => semaineDe(Date.parse(`${date}T12:00:00Z`) / 60_000);

/**
 * Totaux des semaines connues d'un état (en cours et passées) enregistrés pour les classements pays et monde.
 * Appelé à chaque écriture du coureur et par la tâche minute.
 */
export async function noterSemaines(j: Jeu, joueurId: string, coureurId: string, etat: EtatCoureur) {
  if (!etat.ligue) return;
  const debuts = [etat.ligue.debut, ...etat.ligue.historique.map(([d]) => d)];
  const lignes = debuts.flatMap((debut) => {
    const x = totauxDeSemaine(etat, debut);
    return x ? [{ joueur_id: joueurId, semaine: idSemaine(debut), km: x.km, dplus: x.dplus, calcule_t: etat.t }] : [];
  });
  if (lignes.length) verifier(await j.db.from("classement_semaines").upsert(lignes), "Totaux de la semaine");
  verifier(await j.db.from("coureurs").update({ classement_t: etat.t }).eq("id", coureurId), "Date des totaux");
}

/** Tâche minute : met à jour les totaux des coureurs les moins récemment calculés (au plus `max`). */
export async function rafraichirClassements(j: Jeu, t: Minute, max: number): Promise<number> {
  const coureurs = verifier(
    await j.db
      .from("coureurs")
      .select("id, joueur_id, etat, version, lon, lat")
      .lt("classement_t", t - j.p.classements.fraicheurMin)
      .order("classement_t", { ascending: true })
      .limit(max),
    "Coureurs à recalculer",
  ) as LigneCoureur[];
  const etats = await avancerCoureurs(j, coureurs, t);
  for (const c of coureurs) {
    // Un joueur supprimé entre la lecture et l'écriture (clé étrangère) ne bloque pas les suivants.
    try {
      await noterSemaines(j, c.joueur_id, c.id, etats.get(c.joueur_id) ?? c.etat);
    } catch (e) {
      console.error(`Classements, coureur ${c.id} :`, e instanceof Error ? e.message : e);
    }
  }
  return coureurs.length;
}

function lireOptions(params: URLSearchParams): { portee: Portee; mesure: Mesure; precedente: boolean } {
  const portee = params.get("portee") ?? "amis";
  const mesure = params.get("mesure") ?? "km";
  const semaine = params.get("semaine") ?? "courante";
  if (portee !== "amis" && portee !== "pays" && portee !== "monde") throw new ErreurJeu(400, "portee", "Classement inconnu : amis, pays ou monde.");
  if (mesure !== "km" && mesure !== "dplus") throw new ErreurJeu(400, "mesure", "Mesure inconnue : km ou dplus.");
  if (semaine !== "courante" && semaine !== "precedente") throw new ErreurJeu(400, "semaine", "Semaine inconnue : courante ou precedente.");
  return { portee, mesure, precedente: semaine === "precedente" };
}

type Ligne = { joueur_id: string; pseudo: string; valeur: number; rang: number; total: number };

async function classementSql(j: Jeu, semaine: string, mesure: Mesure, pays: string | null, joueurId: string): Promise<Ligne[]> {
  const r = verifier(
    await j.db.rpc("classement", { p_semaine: semaine, p_mesure: mesure, p_pays: pays, p_joueur: joueurId, p_limite: j.p.classements.top }),
    "Classement",
  ) as { joueur_id: string; pseudo: string; valeur: number | string; rang: number | string; total: number | string }[];
  return r.map((x) => ({ joueur_id: x.joueur_id, pseudo: x.pseudo, valeur: Number(x.valeur), rang: Number(x.rang), total: Number(x.total) }));
}

/** Badge « Top 100 mondial » : dans le top du classement monde, en km ou en D+, d'une semaine finie. */
async function verifierTop(j: Jeu, joueurId: string, semaine: string): Promise<boolean> {
  for (const mesure of ["km", "dplus"] as const) {
    const lignes = await classementSql(j, semaine, mesure, null, joueurId);
    if (lignes.some((l) => l.joueur_id === joueurId && l.rang <= j.p.classements.top)) return true;
  }
  return false;
}

/** GET /classements?portee=amis|pays|monde&mesure=km|dplus&semaine=courante|precedente */
export async function vueClassement(j: Jeu, joueurId: string, params: URLSearchParams, t: Minute): Promise<VueClassement> {
  const { portee, mesure, precedente } = lireOptions(params);
  let c = await charger(j, joueurId, t);
  await noterSemaines(j, joueurId, c.coureur.id, c.coureur.etat);
  const courante = semaineDe(t);
  const semaine = precedente ? semaineDe(courante.debut - 1) : courante;
  const id = idSemaine(semaine.debut);
  const joueur = verifier(await j.db.from("joueurs").select("pays, compte").eq("id", joueurId).single(), "Joueur") as { pays: string; compte: string };
  const jeune = joueur.compte !== "normal";

  // Fin de semaine : badge Top 100 de la semaine précédente, une seule fois.
  const precedenteId = idSemaine(semaineDe(courante.debut - 1).debut);
  if (!jeune && c.coureur.etat.badges?.[BADGE_TOP] === undefined && (await verifierTop(j, joueurId, precedenteId))) {
    const etat = accorderBadge(c.coureur.etat, BADGE_TOP);
    await ecrireCoureur(j, c, etat, position(c), []);
    c = { ...c, coureur: { ...c.coureur, etat, version: c.coureur.version + 1 } };
  }

  const vue = (lignes: Ligne[], exclu: boolean): VueClassement => {
    const moi = lignes.find((l) => l.joueur_id === joueurId);
    return {
      portee,
      mesure,
      semaine: { debut: iso(semaine.debut), fin: iso(semaine.fin), courante: !precedente },
      pays: portee === "pays" ? joueur.pays : null,
      lignes: lignes
        .filter((l) => l.rang <= j.p.classements.top)
        .map((l) => ({ rang: l.rang, pseudo: l.pseudo, valeur: arrondi(mesure, l.valeur), moi: l.joueur_id === joueurId })),
      moi: moi ? { rang: moi.rang, valeur: arrondi(mesure, moi.valeur) } : null,
      exclu,
      total: lignes[0]?.total ?? 0,
    };
  };

  if (portee !== "amis") return vue(await classementSql(j, id, mesure, portee === "pays" ? joueur.pays : null, joueurId), jeune);

  // Amis : calculé en direct, coureurs avancés jusqu'à maintenant (ou la fin de la semaine choisie).
  const amis = await idsAmis(j, joueurId);
  const autres = amis.length
    ? (verifier(
        await j.db
          .from("joueurs")
          .select("id, pseudo, coureurs(id, joueur_id, etat, version, lon, lat)")
          .in("id", amis.map((a) => a.id)),
        "Amis",
      ) as unknown as { id: string; pseudo: string; coureurs: LigneCoureur | LigneCoureur[] | null }[])
    : [];
  const coureurs = autres.flatMap((a) => (Array.isArray(a.coureurs) ? a.coureurs : a.coureurs ? [a.coureurs] : []));
  const etats = await avancerCoureurs(j, coureurs, Math.min(t, semaine.fin));
  const moiPseudo = (verifier(await j.db.from("joueurs").select("pseudo").eq("id", joueurId).single(), "Pseudo") as { pseudo: string }).pseudo;
  const valeurs = [
    { joueur_id: joueurId, pseudo: moiPseudo, etat: c.coureur.etat as EtatCoureur | undefined },
    ...autres.map((a) => ({ joueur_id: a.id, pseudo: a.pseudo, etat: etats.get(a.id) })),
  ].map((x) => {
    const tot = x.etat && totauxDeSemaine(x.etat, semaine.debut);
    return { joueur_id: x.joueur_id, pseudo: x.pseudo, valeur: tot ? tot[mesure] : 0 };
  });
  const tries = valeurs.sort((a, b) => b.valeur - a.valeur || a.pseudo.localeCompare(b.pseudo));
  return vue(
    tries.map((x, i) => ({ ...x, rang: i + 1, total: tries.length })),
    false,
  );
}
