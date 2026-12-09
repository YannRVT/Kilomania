// Ligues : groupe de la semaine (30 au plus, palier et niveau proches), score en direct, règlement
// des semaines finies (montées, descentes, récompenses). Le score vient du moteur (état.ligue).
import { palierSuivant, recompense, resultat, tailleZone, type Palier, type Resultat } from "../moteur/ligues.ts";
import { crediterLigue, scoreDeSemaine } from "../moteur/moteur.ts";
import { idSemaine, semaineDe } from "../moteur/semaine.ts";
import type { EtatCoureur, Minute } from "../moteur/types.ts";
import { avancerCoureurs, charger, ecrireCoureur, iso, position, verifier, type Jeu, type LigneCoureur } from "./jeu.ts";

export interface MembreLigue {
  pseudo: string;
  niveau: number;
  /** Points de la semaine : km + D+/50 m, arrondis. */
  score: number;
  rang: number;
  moi: boolean;
}

export interface VueLigue {
  semaine: { debut: string; fin: string };
  palier: Palier;
  membres: MembreLigue[];
  /** Nombre de places en zone de montée (en tête) et de descente (en queue) ; 0 en Diamant ou en Bronze. */
  zones: { montee: number; descente: number };
  /** Dernière semaine réglée du joueur. */
  dernierResultat: { palier: Palier; rang: number; taille: number; resultat: Resultat; palierSuivant: Palier; recompense: number } | null;
}

/** Les membres d'un groupe et leur coureur, avancé en mémoire jusqu'à tFin. */
async function membres(j: Jeu, groupeId: string, tFin: Minute): Promise<{ joueurId: string; pseudo: string; etat: EtatCoureur | null }[]> {
  const lignes = verifier(
    // Un membre dont la suppression est demandée n'apparaît plus dans le groupe (ni au règlement).
    await j.db
      .from("ligue_membres")
      .select("joueur_id, joueurs!inner(pseudo, suppression_le, coureurs(id, joueur_id, etat, version, lon, lat))")
      .eq("groupe_id", groupeId)
      .is("joueurs.suppression_le", null),
    "Membres du groupe",
  ) as unknown as { joueur_id: string; joueurs: { pseudo: string; coureurs: LigneCoureur | LigneCoureur[] | null } }[];
  const liste = lignes.map((l) => ({
    joueurId: l.joueur_id,
    pseudo: l.joueurs.pseudo,
    coureur: (Array.isArray(l.joueurs.coureurs) ? l.joueurs.coureurs[0] : l.joueurs.coureurs) ?? null,
  }));
  const etats = await avancerCoureurs(j, liste.flatMap((l) => (l.coureur ? [l.coureur] : [])), tFin);
  return liste.map((l) => ({ joueurId: l.joueurId, pseudo: l.pseudo, etat: etats.get(l.joueurId) ?? null }));
}

/** Classement par score décroissant ; à égalité, l'ordre alphabétique des pseudos (stable). */
function classer<T extends { pseudo: string; score: number }>(xs: T[]): (T & { rang: number })[] {
  return [...xs].sort((a, b) => b.score - a.score || a.pseudo.localeCompare(b.pseudo)).map((x, i) => ({ ...x, rang: i + 1 }));
}

/** Règle un groupe d'une semaine finie : scores à la fin de la semaine, rangs, montées, récompenses. */
async function reglerGroupe(j: Jeu, groupeId: string, palier: Palier, debut: Minute, fin: Minute) {
  const liste = await membres(j, groupeId, fin);
  const classes = classer(liste.map((m) => ({ ...m, score: (m.etat && scoreDeSemaine(m.etat, debut)) ?? 0 })));
  const n = classes.length;
  const resultats = classes.map((m) => {
    const r = resultat(m.rang, n, palier, j.p);
    return {
      joueur_id: m.joueurId,
      score: Math.round(m.score * 10) / 10,
      rang: m.rang,
      taille: n,
      resultat: r,
      palier_suivant: palierSuivant(palier, r, j.p),
      // Seuls ceux qui ont roulé dans la semaine sont récompensés.
      recompense: m.score > 0 ? recompense(m.rang, n, palier, j.p) : 0,
    };
  });
  verifier(await j.db.rpc("regler_ligue", { p_groupe: groupeId, p_resultats: resultats }), "Règlement du groupe");
}

/** Lundi (date) d'une semaine → bornes en minutes. */
const bornes = (date: string) => semaineDe(Date.parse(`${date}T12:00:00Z`) / 60_000);

/** GET /ligue */
export async function vueLigue(j: Jeu, joueurId: string, t: Minute): Promise<VueLigue> {
  let c = await charger(j, joueurId, t);
  const semaine = semaineDe(t);
  const id = idSemaine(semaine.debut);

  // 1. Semaines finies dont le groupe n'est pas encore réglé : on les règle (le premier membre venu s'en charge).
  type Passe = { semaine: string; groupe_id: string; palier: Palier; ligue_groupes: { regle_le: string | null } };
  const passees = verifier(
    await j.db
      .from("ligue_membres")
      .select("semaine, groupe_id, palier, ligue_groupes!inner(regle_le)")
      .eq("joueur_id", joueurId)
      .lt("semaine", id)
      .is("ligue_groupes.regle_le", null),
    "Semaines à régler",
  ) as unknown as Passe[];
  for (const x of passees) {
    const b = bornes(x.semaine);
    await reglerGroupe(j, x.groupe_id, x.palier, b.debut, b.fin);
  }

  // 2. Récompenses réglées et pas encore versées : créditées sur le coureur (une fois, voir crediterLigue).
  type Reglee = { semaine: string; palier: Palier; rang: number; taille: number; resultat: Resultat; palier_suivant: Palier; recompense: number; versee_le: string | null };
  const reglees = verifier(
    await j.db
      .from("ligue_membres")
      .select("semaine, palier, rang, taille, resultat, palier_suivant, recompense, versee_le")
      .eq("joueur_id", joueurId)
      .lt("semaine", id)
      .not("resultat", "is", null)
      .order("semaine", { ascending: false }),
    "Semaines réglées",
  ) as Reglee[];
  for (const r of reglees.filter((x) => x.versee_le === null)) {
    if (r.recompense > 0) {
      const v = crediterLigue(c.coureur.etat, r.recompense, bornes(r.semaine).debut, `Ligue ${r.palier} : ${r.rang}e sur ${r.taille}`);
      if (v.transactions.length) {
        await ecrireCoureur(j, c, v.etat, position(c), v.transactions);
        c = { ...c, coureur: { ...c.coureur, etat: v.etat, version: c.coureur.version + 1 } };
      }
    }
    verifier(await j.db.from("ligue_membres").update({ versee_le: iso(t) }).eq("joueur_id", joueurId).eq("semaine", r.semaine), "Récompense versée");
  }

  // 3. Le groupe de la semaine : palier issu de la dernière semaine réglée, Bronze au départ.
  const dernier = reglees[0] ?? null;
  const palier: Palier = dernier?.palier_suivant ?? "bronze";
  const niveau = c.coureur.etat.niveau;
  const { groupeMax, ecartNiveauMin, ecartNiveauPct } = j.p.ligues;
  const ecart = Math.max(ecartNiveauMin, Math.round((niveau * ecartNiveauPct) / 100));
  const groupeId = verifier(
    await j.db.rpc("rejoindre_ligue", { p_joueur: joueurId, p_semaine: id, p_palier: palier, p_niveau: niveau, p_ecart: ecart, p_max: groupeMax }),
    "Groupe de ligue",
  ) as string;
  // Le palier du groupe fait foi (un joueur déjà inscrit cette semaine garde le sien).
  const groupe = verifier(await j.db.from("ligue_groupes").select("palier").eq("id", groupeId).single(), "Palier du groupe") as { palier: Palier };

  const liste = await membres(j, groupeId, t);
  const classes = classer(
    liste.map((m) => {
      const etat = m.joueurId === joueurId ? c.coureur.etat : m.etat;
      return { joueurId: m.joueurId, pseudo: m.pseudo, niveau: etat?.niveau ?? 1, score: (etat && scoreDeSemaine(etat, semaine.debut)) ?? 0 };
    }),
  );
  const z = tailleZone(classes.length, j.p);
  const paliers = j.p.ligues.paliers as Palier[];
  return {
    semaine: { debut: iso(semaine.debut), fin: iso(semaine.fin) },
    palier: groupe.palier,
    membres: classes.map((m) => ({ pseudo: m.pseudo, niveau: m.niveau, score: Math.floor(m.score), rang: m.rang, moi: m.joueurId === joueurId })),
    zones: {
      montee: groupe.palier === paliers.at(-1) ? 0 : z,
      descente: groupe.palier === paliers[0] ? 0 : z,
    },
    dernierResultat: dernier && {
      palier: dernier.palier,
      rang: dernier.rang,
      taille: dernier.taille,
      resultat: dernier.resultat,
      palierSuivant: dernier.palier_suivant,
      recompense: dernier.recompense,
    },
  };
}
