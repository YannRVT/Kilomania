// Boutique de packs de pignons (phase 20). L'app achète auprès du store via RevenueCat ; le serveur
// ne crédite que ce que RevenueCat confirme (reçu vérifié auprès d'Apple ou de Google), une seule fois
// par reçu (clé primaire de la table achats, crédit atomique dans crediter_achat).
import { appliquer } from "../moteur/moteur.ts";
import type { Minute } from "../moteur/types.ts";
import { charger, ctx, ErreurJeu, verifier, type Charge, type Jeu } from "./jeu.ts";

export const URL_REVENUECAT = "https://api.revenuecat.com";

/** Accès à l'API REST de RevenueCat (clé secrète REVENUECAT_SECRET_KEY). Sans clé, la boutique est fermée. */
export interface RevenueCat {
  url: string;
  cle?: string;
}

export interface VuePack {
  nom: string;
  /** Identifiant du produit dans les stores et RevenueCat. */
  produit: string;
  euros: number;
  pignons: number;
  /** Pignons reçus en l'achetant maintenant (doublés au premier achat). */
  pignonsCredites: number;
}

export interface VueBoutique {
  pignons: number;
  premierAchatDouble: boolean;
  /** Faux si le serveur n'a pas de clé RevenueCat : l'app n'ouvre pas le store. */
  disponible: boolean;
  packs: VuePack[];
}

export interface VueAchats extends VueBoutique {
  /** Achats crédités par cette synchronisation (vide si rien de nouveau). */
  credites: { pack: string; pignons: number }[];
}

function vueBoutique(j: Jeu, c: Charge, rc: RevenueCat): VueBoutique {
  const { etat } = c.coureur;
  const premier = etat.packsAchetes === 0;
  return {
    pignons: etat.pignons,
    premierAchatDouble: premier,
    disponible: Boolean(rc.cle),
    packs: j.p.packs.map((p) => ({ ...p, pignonsCredites: premier ? p.pignons * 2 : p.pignons })),
  };
}

/** GET /boutique */
export async function boutique(j: Jeu, rc: RevenueCat, joueurId: string, t: Minute): Promise<VueBoutique> {
  return vueBoutique(j, await charger(j, joueurId, t), rc);
}

interface AchatStore {
  id: string;
  produit: string;
  acheteLe: string;
  magasin: string | null;
}

/** Achats ponctuels (non-abonnements) que RevenueCat a validés pour ce joueur. */
async function achatsRevenueCat(rc: RevenueCat, joueurId: string): Promise<AchatStore[]> {
  if (!rc.cle) throw new ErreurJeu(503, "boutique_fermee", "La boutique n'est pas disponible pour le moment.");
  const indisponible = new ErreurJeu(502, "store", "Le store n'a pas pu confirmer tes achats. Aucun pignon n'a été débité ni crédité : réessaie dans un instant.");
  let r: Response;
  try {
    r = await fetch(`${rc.url}/v1/subscribers/${encodeURIComponent(joueurId)}`, {
      headers: { authorization: `Bearer ${rc.cle}`, accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    console.error("RevenueCat :", e);
    throw indisponible;
  }
  if (!r.ok) {
    console.error(`RevenueCat : HTTP ${r.status}`, await r.text().catch(() => ""));
    throw indisponible;
  }
  type Brut = { id?: unknown; purchase_date?: unknown; store?: unknown };
  const corps = (await r.json()) as { subscriber?: { non_subscriptions?: Record<string, Brut[]> } };
  const achats: AchatStore[] = [];
  for (const [produit, liste] of Object.entries(corps.subscriber?.non_subscriptions ?? {}))
    for (const a of liste ?? [])
      if (typeof a.id === "string" && typeof a.purchase_date === "string")
        achats.push({ id: a.id, produit, acheteLe: a.purchase_date, magasin: typeof a.store === "string" ? a.store : null });
  // Ordre d'achat : le premier pack acheté est celui qui est doublé.
  return achats.sort((a, b) => Date.parse(a.acheteLe) - Date.parse(b.acheteLe));
}

/**
 * POST /achats : après un achat (ou une restauration) dans l'app, crédite les achats confirmés par
 * RevenueCat qui ne l'ont pas encore été. Rejouer l'appel ne crédite jamais deux fois.
 */
export async function synchroniserAchats(j: Jeu, rc: RevenueCat, joueurId: string, t: Minute): Promise<VueAchats> {
  const store = await achatsRevenueCat(rc, joueurId);
  const connus = new Set(
    (verifier(await j.db.from("achats").select("id").in("id", store.length ? store.map((a) => a.id) : [""]), "Achats connus") as { id: string }[]).map(
      (a) => a.id,
    ),
  );
  const credites: VueAchats["credites"] = [];
  let c = await charger(j, joueurId, t);
  for (const a of store) {
    if (connus.has(a.id)) continue;
    const pack = j.p.packs.find((p) => p.produit === a.produit);
    if (!pack) continue; // produit d'une autre boutique : rien à créditer ici
    for (let essai = 0; ; essai++) {
      const r = appliquer(c.coureur.etat, { type: "crediterPack", pack: pack.nom }, ctx(j));
      if (r.refus) throw new ErreurJeu(500, r.refus.code, r.refus.message);
      // crediterPack n'écrit qu'une ligne au journal : le crédit du pack.
      const [tx] = r.transactions;
      const { data, error } = await j.db.rpc("crediter_achat", {
        p_achat: { id: a.id, joueur_id: joueurId, produit: a.produit, pack: pack.nom, pignons: tx.montant, magasin: a.magasin, achete_le: a.acheteLe },
        p_coureur: c.coureur.id,
        p_version: c.coureur.version,
        p_etat: r.etat,
        p_transaction: { t: tx.t, motif: tx.motif, montant: tx.montant, detail: tx.detail ?? null, libelle: `Pack ${pack.nom}` },
      });
      if (error?.code === "40001" && essai < 2) {
        c = await charger(j, joueurId, t); // le coureur a bougé entre-temps : on recommence sur l'état frais
        continue;
      }
      if (error) throw new ErreurJeu(error.code === "40001" ? 409 : 500, "achat", "Le crédit de ton achat a échoué. Réessaie : il ne sera crédité qu'une fois.");
      if (data === true) {
        credites.push({ pack: pack.nom, pignons: tx.montant });
        c = { ...c, coureur: { ...c.coureur, etat: r.etat, version: c.coureur.version + 1 } };
      }
      break;
    }
  }
  return { ...vueBoutique(j, c, rc), credites };
}
