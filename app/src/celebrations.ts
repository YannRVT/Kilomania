// Célébrations (phase 30) : quels grands moments montrer, une seule fois chacun, sans file d'attente.
// Fonction pure : la mémoire des moments déjà célébrés est passée et rendue. Testé par tests/celebrations.test.ts.
import type { Gain } from "../../serveur/jeu.ts";
import type { VueLigue } from "../../serveur/ligues.ts";

export type Moment =
  | { type: "col"; nom: string; montant: number }
  | { type: "ville"; nom: string; montant: number }
  | { type: "badge"; nom: string; montant: number }
  | { type: "ligue"; palier: string; recompense: number };

/** Ce qu'on montre : un moment seul, ou un récapitulatif quand plusieurs sont arrivés depuis la dernière visite. */
export type Celebration =
  | { type: "seul"; moment: Moment }
  | { type: "recap"; cols: number; villes: number; badges: number; ligue: Moment | null; pignons: number };

/** Taille de la mémoire : au-delà, les plus anciens sont oubliés (ils ne reviendront plus dans `gains`). */
export const MEMOIRE_MAX = 200;

const cleGain = (g: Gain) => `${g.motif}:${g.t}:${g.libelle ?? ""}`;
const cleLigue = (l: VueLigue) => `ligue:${l.semaine.debut}`;

/**
 * Moments nouveaux depuis la dernière fois. `deja` à null = premier lancement : tout est marqué vu, rien n'est
 * célébré (pas de fête pour l'historique d'avant l'installation).
 */
export function aCelebrer(gains: Gain[], ligue: VueLigue | null, deja: string[] | null): { celebration: Celebration | null; deja: string[] } {
  const montee = ligue?.dernierResultat?.resultat === "monte" ? ligue : null;
  const candidats: { cle: string; moment: Moment }[] = [
    ...gains
      .filter((g) => g.motif !== "defi")
      .map((g) => ({ cle: cleGain(g), moment: { type: g.motif as "col" | "ville" | "badge", nom: g.libelle ?? "", montant: g.montant } })),
    ...(montee ? [{ cle: cleLigue(montee), moment: { type: "ligue" as const, palier: montee.palier, recompense: montee.dernierResultat?.recompense ?? 0 } }] : []),
  ];
  const vus = new Set(deja ?? []);
  const nouveaux = deja === null ? [] : candidats.filter((c) => !vus.has(c.cle));
  const memoire = [...new Set([...candidats.map((c) => c.cle), ...(deja ?? [])])].slice(0, MEMOIRE_MAX);
  if (nouveaux.length === 0) return { celebration: null, deja: memoire };
  if (nouveaux.length === 1) return { celebration: { type: "seul", moment: nouveaux[0].moment }, deja: memoire };
  const compte = (t: Moment["type"]) => nouveaux.filter((c) => c.moment.type === t).length;
  return {
    celebration: {
      type: "recap",
      cols: compte("col"),
      villes: compte("ville"),
      badges: compte("badge"),
      ligue: nouveaux.find((c) => c.moment.type === "ligue")?.moment ?? null,
      pignons: nouveaux.reduce((s, c) => s + (c.moment.type === "ligue" ? c.moment.recompense : c.moment.montant), 0),
    },
    deja: memoire,
  };
}

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Textes de la célébration : titre court en capitales d'affiche, puis une ligne. */
export function textes(c: Celebration): { titre: string; ligne: string } {
  if (c.type === "seul") {
    const m = c.moment;
    if (m.type === "col") return { titre: "Col franchi", ligne: `${m.nom} · +${m.montant} pignons` };
    if (m.type === "ville") return { titre: "Nouvelle ville", ligne: `${m.nom} · +${m.montant} pignons` };
    if (m.type === "badge") return { titre: "Badge gagné", ligne: `${m.nom} · +${m.montant} pignons` };
    return { titre: "Montée en ligue", ligne: `Tu passes en ${m.palier}${m.recompense ? ` · +${m.recompense} pignons` : ""}` };
  }
  const parts = [c.cols && pluriel(c.cols, "col"), c.villes && pluriel(c.villes, "nouvelle ville").replace("nouvelle villes", "nouvelles villes"), c.badges && pluriel(c.badges, "badge"), c.ligue && "une montée en ligue"].filter(Boolean);
  return { titre: "Pendant ton absence", ligne: `${parts.join(", ")} · +${c.pignons} pignons` };
}
