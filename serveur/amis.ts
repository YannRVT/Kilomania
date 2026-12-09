// Amis : ajout par code ami ou par lien de partage (sans import des contacts), retrait, fil d'activité.
// L'amitié est symétrique : une seule ligne par paire dans `amities`, joueur_a < joueur_b.
import type { Minute } from "../moteur/types.ts";
import { echapper, page } from "./inscription.ts";
import { ErreurJeu, iso, verifier, type Jeu } from "./jeu.ts";

/** Code ami : 6 caractères, sans 0/O ni 1/I/L (voir la migration des amis). */
const FORMAT_CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/;
const FIL_MAX = 30;

export interface VueAmis {
  /** Mon code ami et mon lien de partage. */
  code: string;
  lien: string;
  /** Du plus récent au plus ancien ; `code` sert à retirer l'ami. */
  amis: { pseudo: string; code: string; depuis: string; niveau: number }[];
  /** Exploits des amis, du plus récent au plus ancien. */
  fil: { t: string; pseudo: string; texte: string }[];
}

export interface Invitation {
  pseudo: string;
  code: string;
  /** Déjà ami, ou mon propre code : l'app n'affiche alors pas le bouton d'ajout. */
  deja: boolean;
  soiMeme: boolean;
}

const normaliser = (brut: unknown) => (typeof brut === "string" ? brut.trim().toUpperCase().replace(/\s+/g, "") : "");
const paire = (x: string, y: string) => (x < y ? { joueur_a: x, joueur_b: y } : { joueur_a: y, joueur_b: x });
export const lienAmi = (urlPublique: string, code: string) => `${urlPublique}/ami/${code}`;

async function parCode(j: Jeu, brut: unknown): Promise<{ id: string; pseudo: string; code_ami: string }> {
  const code = normaliser(brut);
  const trouve = FORMAT_CODE.test(code)
    ? verifier(await j.db.from("joueurs").select("id, pseudo, code_ami").eq("code_ami", code).is("suppression_le", null).maybeSingle(), "Recherche du code ami")
    : null;
  if (!trouve) throw new ErreurJeu(404, "code_inconnu", "Aucun joueur avec ce code ami. Vérifie les 6 caractères.");
  return trouve as { id: string; pseudo: string; code_ami: string };
}

export async function idsAmis(j: Jeu, joueurId: string): Promise<{ id: string; depuis: string }[]> {
  const lignes = verifier(
    await j.db.from("amities").select("joueur_a, joueur_b, cree_le").or(`joueur_a.eq.${joueurId},joueur_b.eq.${joueurId}`),
    "Liste des amis",
  ) as { joueur_a: string; joueur_b: string; cree_le: string }[];
  const amis = lignes.map((l) => ({ id: l.joueur_a === joueurId ? l.joueur_b : l.joueur_a, depuis: l.cree_le }));
  if (!amis.length) return amis;
  // Un ami dont la suppression est demandée disparaît (carte, classement, liste) ; il revient s'il annule.
  const actifs = new Set(
    (
      verifier(await j.db.from("joueurs").select("id").in("id", amis.map((a) => a.id)).is("suppression_le", null), "Amis actifs") as { id: string }[]
    ).map((x) => x.id),
  );
  return amis.filter((a) => actifs.has(a.id));
}

/** « Col du Tourmalet » → « le col du Tourmalet » ; un nom sans type reste entre guillemets. */
export function avecArticle(nom: string): string {
  const types: [RegExp, string][] = [
    [/^Col\b/, "le col"],
    [/^Côte\b/, "la côte"],
    [/^Montée\b/, "la montée"],
    [/^Mont\b/, "le mont"],
    [/^Port\b/, "le port"],
    [/^Pas\b/, "le pas"],
    [/^Puy\b/, "le puy"],
  ];
  if (nom === "Côte") return "une côte";
  for (const [re, article] of types) if (re.test(nom)) return nom.replace(re, article);
  return `« ${nom} »`;
}

async function fil(j: Jeu, amis: { id: string; pseudo: string }[]): Promise<VueAmis["fil"]> {
  if (amis.length === 0) return [];
  const coureurs = verifier(
    await j.db.from("coureurs").select("id, joueur_id").in("joueur_id", amis.map((a) => a.id)),
    "Coureurs des amis",
  ) as { id: string; joueur_id: string }[];
  const pseudoDe = new Map(coureurs.map((c) => [c.id, amis.find((a) => a.id === c.joueur_id)!.pseudo]));
  const ids = [...pseudoDe.keys()];
  if (ids.length === 0) return [];
  const [tx, etapes] = await Promise.all([
    j.db
      .from("transactions")
      .select("coureur_id, t, motif, detail, libelle")
      .in("coureur_id", ids)
      .in("motif", ["col", "badge"])
      .not("libelle", "is", null)
      .order("id", { ascending: false })
      .limit(FIL_MAX),
    j.db
      .from("etapes")
      .select("coureur_id, terminee_le, arrivee_nom, arrivee_code")
      .in("coureur_id", ids)
      .eq("statut", "terminee")
      .not("arrivee_code", "is", null)
      .order("terminee_le", { ascending: false })
      .limit(FIL_MAX),
  ]);
  const items: { ms: number; pseudo: string; texte: string }[] = [];
  for (const x of verifier(tx, "Fil : gains des amis") as { coureur_id: string; t: Minute; motif: string; detail: string | null; libelle: string }[]) {
    const pseudo = pseudoDe.get(x.coureur_id)!;
    // Le badge d'un col double le passage du col : on garde le passage.
    if (x.motif === "badge" && x.detail?.startsWith("col:")) continue;
    const texte = x.motif === "col" ? `${pseudo} a passé ${avecArticle(x.libelle)}` : `${pseudo} a débloqué le badge « ${x.libelle} »`;
    items.push({ ms: x.t * 60_000, pseudo, texte });
  }
  for (const e of verifier(etapes, "Fil : étapes des amis") as { coureur_id: string; terminee_le: string; arrivee_nom: string }[]) {
    const pseudo = pseudoDe.get(e.coureur_id)!;
    items.push({ ms: Date.parse(e.terminee_le), pseudo, texte: `${pseudo} a terminé son étape à ${e.arrivee_nom}` });
  }
  return items
    .sort((a, b) => b.ms - a.ms)
    .slice(0, FIL_MAX)
    .map((x) => ({ t: new Date(x.ms).toISOString(), pseudo: x.pseudo, texte: x.texte }));
}

/** GET /amis */
export async function vueAmis(j: Jeu, joueurId: string, urlPublique: string): Promise<VueAmis> {
  const moi = verifier(await j.db.from("joueurs").select("code_ami").eq("id", joueurId).maybeSingle(), "Code ami") as { code_ami: string } | null;
  if (!moi) throw new ErreurJeu(404, "sans_joueur", "Choisis d'abord un pseudo.");
  const liens = await idsAmis(j, joueurId);
  const joueurs = liens.length
    ? (verifier(
        await j.db.from("joueurs").select("id, pseudo, code_ami, coureurs(etat->niveau)").in("id", liens.map((l) => l.id)),
        "Profils des amis",
      ) as { id: string; pseudo: string; code_ami: string; coureurs: { niveau: number } | { niveau: number }[] | null }[])
    : [];
  const amis = liens
    .map((l) => {
      const x = joueurs.find((p) => p.id === l.id)!;
      const c = Array.isArray(x.coureurs) ? x.coureurs[0] : x.coureurs;
      return { id: x.id, pseudo: x.pseudo, code: x.code_ami, depuis: new Date(l.depuis).toISOString(), niveau: c?.niveau ?? 1 };
    })
    .sort((a, b) => b.depuis.localeCompare(a.depuis));
  return {
    code: moi.code_ami,
    lien: lienAmi(urlPublique, moi.code_ami),
    amis: amis.map(({ id: _id, ...a }) => a),
    fil: await fil(j, amis),
  };
}

/** GET /amis/invitation?code= : qui m'invite, avant de l'ajouter. */
export async function invitation(j: Jeu, joueurId: string, brut: unknown): Promise<Invitation> {
  const autre = await parCode(j, brut);
  const deja = (await idsAmis(j, joueurId)).some((a) => a.id === autre.id);
  return { pseudo: autre.pseudo, code: autre.code_ami, deja, soiMeme: autre.id === joueurId };
}

/** POST /amis { code } */
export async function ajouterAmi(j: Jeu, joueurId: string, corps: unknown, urlPublique: string, t: Minute): Promise<VueAmis> {
  const autre = await parCode(j, (corps as { code?: unknown } | null)?.code);
  if (autre.id === joueurId) throw new ErreurJeu(400, "soi_meme", "C'est ton propre code : partage-le à tes amis.");
  const r = await j.db.from("amities").insert({ ...paire(joueurId, autre.id), cree_le: iso(t) });
  if (r.error?.code === "23505") throw new ErreurJeu(409, "deja_ami", `${autre.pseudo} est déjà dans tes amis.`);
  verifier(r, "Ajout de l'ami");
  return vueAmis(j, joueurId, urlPublique);
}

/** POST /amis/retirer { code } : retire l'ami des deux côtés. */
export async function retirerAmi(j: Jeu, joueurId: string, corps: unknown, urlPublique: string): Promise<VueAmis> {
  const autre = await parCode(j, (corps as { code?: unknown } | null)?.code);
  const { joueur_a, joueur_b } = paire(joueurId, autre.id);
  verifier(await j.db.from("amities").delete().eq("joueur_a", joueur_a).eq("joueur_b", joueur_b), "Retrait de l'ami");
  return vueAmis(j, joueurId, urlPublique);
}

/** GET /ami/<code> : page web du lien de partage, qui ouvre l'app sur l'invitation. */
export async function pageInvitation(j: Jeu, brut: string): Promise<{ statut: number; html: string }> {
  const code = normaliser(brut);
  const trouve = FORMAT_CODE.test(code)
    ? (verifier(await j.db.from("joueurs").select("pseudo").eq("code_ami", code).maybeSingle(), "Lien ami") as { pseudo: string } | null)
    : null;
  if (!trouve) return { statut: 404, html: page("Lien inconnu", "<p>Ce lien d'ami n'est pas valable.</p>") };
  const pseudo = echapper(trouve.pseudo);
  return {
    statut: 200,
    html: page(
      `${pseudo} t'invite sur Kilomania`,
      `<p><b>${pseudo}</b> roule sur Kilomania et t'invite à devenir son ami.</p>
      <p><a class="bouton" href="kilomania://ami/${code}">Ouvrir dans Kilomania</a></p>
      <p class="petit">Pas encore l'app ? Installe Kilomania puis saisis le code ami <b>${code}</b> dans l'onglet Amis.</p>`,
    ),
  };
}
