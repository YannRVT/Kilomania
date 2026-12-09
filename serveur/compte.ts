// Réglages et compte (phase 24) : unités, e-mail rattaché pour se connecter sur un nouveau téléphone,
// suppression du compte avec un délai pour annuler.
//
// Connexion sur un nouveau téléphone : le joueur rattache d'abord un e-mail à son compte (code à 6 chiffres
// envoyé par le serveur, vérifié ici). Sur le nouveau téléphone, le serveur demande à Supabase Auth un code
// de connexion pour ce compte (sans envoi) et l'envoie par e-mail ; l'app le vérifie auprès de Supabase,
// qui ouvre une session sur le même compte. Les e-mails passent tous par Resend, comme le consentement.
import { createHash, randomInt } from "node:crypto";
import type { Minute } from "../moteur/types.ts";
import type { EnvoyerEmail } from "./email.ts";
import { ErreurJeu, iso, verifier, type Jeu, type Unites } from "./jeu.ts";

export interface VueCompte {
  /** E-mail confirmé rattaché au compte, null tant qu'il n'y en a pas (compte de ce seul téléphone). */
  email: string | null;
  /** E-mail en attente de son code, s'il y en a un. */
  emailEnAttente: string | null;
  unites: Unites;
  /** Suppression demandée : date d'effacement définitif ; null sinon. */
  suppression: { demandeeLe: string; effacementLe: string } | null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hacher = (code: string) => createHash("sha256").update(code).digest("hex");

function lireEmail(corps: unknown): string {
  const email = (corps as { email?: unknown } | null)?.email;
  if (typeof email !== "string" || email.length > 254 || !EMAIL.test(email.trim())) throw new ErreurJeu(400, "email_invalide", "Cette adresse e-mail n'est pas valide.");
  return email.trim().toLowerCase();
}

/** Refuse un nouvel envoi vers cette adresse avant le délai de renvoi. */
async function verifierRenvoi(j: Jeu, email: string, t: Minute) {
  const d = verifier(await j.db.from("codes_email").select("envoye_le").eq("email", email).maybeSingle(), "Dernier envoi") as { envoye_le: string } | null;
  const attente = d ? Math.ceil(Date.parse(d.envoye_le) / 60_000 + j.p.compte.renvoiMin - t) : 0;
  if (attente > 0) throw new ErreurJeu(429, "renvoi_trop_tot", `Attends encore ${attente} min avant de redemander un code.`, { attenteMin: attente });
}

async function lireJoueur(j: Jeu, joueurId: string) {
  const r = verifier(await j.db.from("joueurs").select("unites, suppression_le").eq("id", joueurId).maybeSingle(), "Lecture du compte") as {
    unites: Unites;
    suppression_le: string | null;
  } | null;
  if (!r) throw new ErreurJeu(404, "sans_joueur", "Choisis d'abord un pseudo.");
  return r;
}

/** GET /compte : accessible aussi pendant le délai de suppression (pour annuler). */
export async function vueCompte(j: Jeu, joueurId: string): Promise<VueCompte> {
  const joueur = await lireJoueur(j, joueurId);
  const { data, error } = await j.db.auth.admin.getUserById(joueurId);
  if (error) throw new Error(`Lecture de l'e-mail : ${error.message}`);
  const attente = verifier(
    await j.db.from("codes_email").select("email").eq("joueur_id", joueurId).not("code_hash", "is", null).order("envoye_le", { ascending: false }).limit(1),
    "E-mail en attente",
  ) as { email: string }[];
  const suppression = joueur.suppression_le
    ? {
        demandeeLe: new Date(joueur.suppression_le).toISOString(),
        effacementLe: new Date(Date.parse(joueur.suppression_le) + j.p.compte.suppressionDelaiJours * 86_400_000).toISOString(),
      }
    : null;
  return {
    email: data.user.email_confirmed_at ? (data.user.email ?? null) : null,
    emailEnAttente: attente[0]?.email ?? null,
    unites: joueur.unites,
    suppression,
  };
}

/** POST /compte/unites { unites: "km" | "mi" } */
export async function reglerUnites(j: Jeu, joueurId: string, corps: unknown): Promise<VueCompte> {
  const unites = (corps as { unites?: unknown } | null)?.unites;
  if (unites !== "km" && unites !== "mi") throw new ErreurJeu(400, "unites", "Unités : km ou mi.");
  await lireJoueur(j, joueurId);
  verifier(await j.db.from("joueurs").update({ unites }).eq("id", joueurId), "Unités");
  return vueCompte(j, joueurId);
}

/** POST /compte/email { email } : envoie un code pour rattacher cette adresse au compte. */
export async function demanderRattachement(j: Jeu, envoyer: EnvoyerEmail, joueurId: string, corps: unknown, t: Minute): Promise<VueCompte> {
  const email = lireEmail(corps);
  await lireJoueur(j, joueurId);
  const proprietaire = verifier(await j.db.rpc("joueur_par_email", { p_email: email }), "Adresse déjà utilisée") as string | null;
  if (proprietaire === joueurId) throw new ErreurJeu(409, "deja_rattache", "Cette adresse est déjà celle de ton compte.");
  if (proprietaire) throw new ErreurJeu(409, "email_pris", "Cette adresse est déjà rattachée à un autre compte.");
  await verifierRenvoi(j, email, t);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  verifier(
    await j.db.from("codes_email").upsert({
      email,
      joueur_id: joueurId,
      code_hash: hacher(code),
      expire_le: iso(t + j.p.compte.codeValiditeMin),
      essais: 0,
      envoye_le: iso(t),
    }),
    "Code de rattachement",
  );
  await envoyer({
    to: email,
    subject: `Kilomania : ton code ${code}`,
    html: `<!doctype html><html lang="fr"><body style="font-family:sans-serif;max-width:560px">
      <h1>Kilomania</h1><p>Ton code pour rattacher cette adresse à ton compte :</p>
      <p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p>
      <p>Il est valable ${j.p.compte.codeValiditeMin} minutes. Avec cette adresse, tu retrouveras ton coureur sur un autre téléphone.</p>
      <p style="color:#59636e">Si tu n'as rien demandé, ignore cet e-mail.</p></body></html>`,
    text: `Ton code Kilomania : ${code} (valable ${j.p.compte.codeValiditeMin} minutes).
Avec cette adresse, tu retrouveras ton coureur sur un autre téléphone. Si tu n'as rien demandé, ignore cet e-mail.`,
  });
  return vueCompte(j, joueurId);
}

/** POST /compte/email/valider { code } : rattache l'adresse si le code est le bon. */
export async function validerRattachement(j: Jeu, joueurId: string, corps: unknown, t: Minute): Promise<VueCompte> {
  const code = (corps as { code?: unknown } | null)?.code;
  if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) throw new ErreurJeu(400, "code_invalide", "Le code fait 6 chiffres.");
  const d = (
    verifier(
      await j.db.from("codes_email").select("email, code_hash, expire_le, essais").eq("joueur_id", joueurId).not("code_hash", "is", null).order("envoye_le", { ascending: false }).limit(1),
      "Code de rattachement",
    ) as { email: string; code_hash: string; expire_le: string; essais: number }[]
  )[0];
  if (!d) throw new ErreurJeu(404, "sans_code", "Demande d'abord un code.");
  if (Date.parse(d.expire_le) / 60_000 <= t || d.essais >= j.p.compte.codeEssaisMax)
    throw new ErreurJeu(410, "code_expire", "Ce code n'est plus valable : demandes-en un nouveau.");
  if (hacher(code.trim()) !== d.code_hash) {
    verifier(await j.db.from("codes_email").update({ essais: d.essais + 1 }).eq("email", d.email), "Essai du code");
    throw new ErreurJeu(400, "code_faux", "Ce n'est pas le bon code.");
  }
  const { error } = await j.db.auth.admin.updateUserById(joueurId, { email: d.email, email_confirm: true });
  if (error) {
    if (/already|registered|exists/i.test(error.message)) throw new ErreurJeu(409, "email_pris", "Cette adresse est déjà rattachée à un autre compte.");
    throw new Error(`Rattachement de l'e-mail : ${error.message}`);
  }
  verifier(await j.db.from("codes_email").update({ joueur_id: null, code_hash: null, expire_le: null, essais: 0 }).eq("email", d.email), "Code utilisé");
  return vueCompte(j, joueurId);
}

/**
 * POST /connexion/code { email } : sur un nouveau téléphone. Si l'adresse est celle d'un compte (et qu'il
 * n'est pas en cours de suppression), envoie un code de connexion généré par Supabase Auth. La réponse
 * est la même dans tous les cas : elle ne dit pas si l'adresse a un compte.
 */
export async function demanderConnexion(j: Jeu, envoyer: EnvoyerEmail, corps: unknown, t: Minute): Promise<{ envoye: true }> {
  const email = lireEmail(corps);
  await verifierRenvoi(j, email, t);
  verifier(await j.db.from("codes_email").upsert({ email, envoye_le: iso(t) }), "Envoi du code de connexion");
  const joueurId = verifier(await j.db.rpc("joueur_par_email", { p_email: email }), "Compte de l'adresse") as string | null;
  if (!joueurId || (await lireJoueur(j, joueurId)).suppression_le) return { envoye: true };
  // Le compte existe : sans lui, generateLink en créerait un.
  const { data, error } = await j.db.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(`Code de connexion : ${error.message}`);
  const code = data.properties.email_otp;
  await envoyer({
    to: email,
    subject: `Kilomania : ton code de connexion ${code}`,
    html: `<!doctype html><html lang="fr"><body style="font-family:sans-serif;max-width:560px">
      <h1>Kilomania</h1><p>Ton code pour retrouver ton coureur sur ce téléphone :</p>
      <p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p>
      <p style="color:#59636e">Si tu n'as rien demandé, ignore cet e-mail : personne ne peut se connecter sans ce code.</p></body></html>`,
    text: `Ton code de connexion Kilomania : ${code}
Si tu n'as rien demandé, ignore cet e-mail : personne ne peut se connecter sans ce code.`,
  });
  return { envoye: true };
}

/**
 * POST /compte/suppression : le compte disparaît tout de suite des classements et de la carte des autres,
 * les autres téléphones sont déconnectés ; effacement définitif après le délai, sauf annulation.
 */
export async function demanderSuppression(j: Jeu, joueurId: string, jeton: string, t: Minute): Promise<VueCompte> {
  const joueur = await lireJoueur(j, joueurId);
  if (!joueur.suppression_le) verifier(await j.db.from("joueurs").update({ suppression_le: iso(t) }).eq("id", joueurId), "Demande de suppression");
  const { error } = await j.db.auth.admin.signOut(jeton, "others");
  if (error) throw new Error(`Déconnexion des autres téléphones : ${error.message}`);
  return vueCompte(j, joueurId);
}

/** POST /compte/suppression/annuler : le compte redevient comme avant. */
export async function annulerSuppression(j: Jeu, joueurId: string): Promise<VueCompte> {
  await lireJoueur(j, joueurId);
  verifier(await j.db.from("joueurs").update({ suppression_le: null }).eq("id", joueurId), "Annulation de la suppression");
  return vueCompte(j, joueurId);
}

/**
 * Efface les comptes dont le délai de suppression est passé : le compte Supabase Auth, et avec lui
 * (suppression en cascade) le joueur, son coureur, ses étapes, son journal, ses achats, ses amitiés.
 * `seul` : limite à un joueur (tests).
 */
export async function purgerComptes(j: Jeu, t: Minute, seul?: string): Promise<number> {
  let q = j.db.from("joueurs").select("id").lte("suppression_le", iso(t - j.p.compte.suppressionDelaiJours * 1440));
  if (seul) q = q.eq("id", seul);
  const ids = (verifier(await q, "Comptes à effacer") as { id: string }[]).map((x) => x.id);
  for (const id of ids) {
    const { error } = await j.db.auth.admin.deleteUser(id);
    if (error) throw new Error(`Effacement du compte ${id} : ${error.message}`);
  }
  return ids.length;
}
