// Inscription : pseudo, cycliste (homme ou femme, prénom, maillot, vélo), tranche d'âge.
// Moins de 15 ans : compte « jeune », actif seulement après le consentement d'un parent par e-mail ;
// en attendant, aucun coureur ni aucune donnée de jeu.
import { createHash, randomBytes } from "node:crypto";
import { nouveauCoureur, transactionsDeDepart } from "../moteur/moteur.ts";
import type { Minute } from "../moteur/types.ts";
import type { EnvoyerEmail } from "./email.ts";
import { enregistrerTransactions, ErreurJeu, iso, masquerEmail, POINT_ZERO, TRANCHES, verifier, vue, type Cycliste, type Jeu, type OptionsInscription, type ResultatInscription } from "./jeu.ts";

type Tranche = (typeof TRANCHES)[number];

const FORMAT_PSEUDO = /^[\p{L}\p{N}_.-]{3,20}$/u;
// Prénom du coureur (pas forcément le sien) : lettres, espaces, tirets, apostrophes.
const FORMAT_PRENOM = /^\p{L}[\p{L}' -]{0,19}$/u;
const FORMAT_EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

interface Inscription {
  pseudo: string;
  cycliste: Cycliste;
  tranche: Tranche;
  emailParent: string | null;
  /** Pays (ISO 3166-1 alpha-2) d'après la région du téléphone ; France à défaut. */
  pays: string;
}

/** Ce que l'écran d'inscription propose : le serveur décide de la liste. */
export function optionsInscription(j: Jeu): OptionsInscription {
  const { maillots, velos } = j.p.inscription;
  return { maillots, velos, tranches: TRANCHES };
}

function lireInscription(j: Jeu, corps: unknown): Inscription {
  const b = (corps ?? {}) as Record<string, unknown>;
  const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const pseudo = texte(b.pseudo);
  if (!FORMAT_PSEUDO.test(pseudo))
    throw new ErreurJeu(400, "pseudo_invalide", "Ton pseudo doit faire 3 à 20 caractères : lettres, chiffres, « _ », « . » ou « - ».");
  const c = (b.cycliste ?? {}) as Record<string, unknown>;
  if (c.genre !== "homme" && c.genre !== "femme") throw new ErreurJeu(400, "genre", "Choisis un coureur ou une coureuse.");
  const prenom = texte(c.prenom).replace(/\s+/g, " ");
  if (!FORMAT_PRENOM.test(prenom))
    throw new ErreurJeu(400, "prenom", "Le prénom de ton coureur fait 1 à 20 lettres (espaces, tirets et apostrophes permis).");
  const { maillots, velos } = j.p.inscription;
  if (!maillots.some((m) => m.id === c.maillot)) throw new ErreurJeu(400, "maillot", "Choisis un maillot dans la liste.");
  if (!velos.some((v) => v.id === c.velo)) throw new ErreurJeu(400, "velo", "Choisis un vélo dans la liste.");
  const tranche = TRANCHES.find((x) => x === b.trancheAge);
  if (!tranche) throw new ErreurJeu(400, "tranche_age", "Indique ta tranche d'âge.");
  let emailParent: string | null = null;
  if (tranche === "moins15") {
    emailParent = texte(b.emailParent).toLowerCase();
    if (!FORMAT_EMAIL.test(emailParent))
      throw new ErreurJeu(400, "email_parent", "Indique l'adresse e-mail d'un parent : il recevra une demande d'accord.");
  }
  const pays = /^[A-Z]{2}$/.test(texte(b.pays).toUpperCase()) ? texte(b.pays).toUpperCase() : "FR";
  return { pseudo, cycliste: { genre: c.genre, prenom, maillot: c.maillot as string, velo: c.velo as string }, tranche, emailParent, pays };
}

export async function creerJoueur(
  j: Jeu,
  envoyer: EnvoyerEmail,
  joueurId: string,
  corps: unknown,
  decalageHoraireMin: number,
  t: Minute,
  urlPublique: string,
): Promise<ResultatInscription> {
  const ins = lireInscription(j, corps);
  const deja = verifier(await j.db.from("joueurs").select("id").eq("id", joueurId).maybeSingle(), "Lecture du joueur");
  if (deja) throw new ErreurJeu(409, "deja_inscrit", "Tu as déjà un coureur.");
  const jeune = ins.tranche === "moins15";
  const inserer = () =>
    j.db.from("joueurs").insert({
      id: joueurId,
      pseudo: ins.pseudo,
      compte: jeune ? "attente_consentement" : "normal",
      tranche_age: ins.tranche,
      cycliste: ins.cycliste,
      pays: ins.pays,
    });
  let r = await inserer();
  // Code ami tiré au hasard par la base : en cas de collision (rarissime), un autre tirage.
  for (let essai = 0; essai < 3 && r.error?.message.includes("code_ami"); essai++) r = await inserer();
  if (r.error?.code === "23505" && r.error.message.includes("pseudo"))
    throw new ErreurJeu(409, "pseudo_pris", `Le pseudo « ${ins.pseudo} » est déjà pris. Choisis-en un autre.`);
  if (r.error?.code === "23514") throw new ErreurJeu(400, "pseudo_invalide", "Ce pseudo n'est pas valide.");
  verifier(r, "Création du joueur");

  if (!jeune) {
    await creerCoureur(j, joueurId, decalageHoraireMin, t);
    return vue(j, joueurId, t);
  }
  try {
    const jeton = nouveauJeton();
    verifier(
      await j.db.from("consentements").insert({
        joueur_id: joueurId,
        email_parent: ins.emailParent,
        jeton_hash: hacher(jeton),
        expire_le: iso(t + j.p.inscription.consentementValiditeJours * 1440),
        decalage_horaire_min: decalageHoraireMin,
        envoye_le: iso(t),
      }),
      "Demande de consentement",
    );
    await envoyer(emailConsentement(ins.emailParent!, ins.pseudo, `${urlPublique}/consentement/${jeton}`, j));
  } catch (e) {
    // Sans e-mail parti, le compte resterait bloqué : on annule l'inscription, le joueur pourra recommencer.
    await j.db.from("joueurs").delete().eq("id", joueurId);
    console.error("Consentement :", e);
    throw new ErreurJeu(503, "email", "L'e-mail pour ton parent n'a pas pu partir. Réessaie dans un instant.");
  }
  return { compte: "attente_consentement", emailParent: masquerEmail(ins.emailParent!) };
}

async function creerCoureur(j: Jeu, joueurId: string, decalageHoraireMin: number, t: Minute) {
  const etat = nouveauCoureur(t, j.p, decalageHoraireMin);
  const coureur = verifier(
    await j.db.from("coureurs").insert({ joueur_id: joueurId, etat, lon: POINT_ZERO.lon, lat: POINT_ZERO.lat }).select("id").single(),
    "Création du coureur",
  );
  await enregistrerTransactions(j, coureur!.id, transactionsDeDepart(etat));
}

// ---------------------------------------------------------------------------
// Consentement parental

const nouveauJeton = () => randomBytes(32).toString("base64url");
const hacher = (jeton: string) => createHash("sha256").update(jeton).digest("hex");
export const FORMAT_JETON = /^[A-Za-z0-9_-]{43}$/;

interface LigneConsentement {
  joueur_id: string;
  email_parent: string;
  expire_le: string;
  decalage_horaire_min: number;
  envoye_le: string;
  envois: number;
  valide_le: string | null;
  joueurs: { pseudo: string; compte: string };
}

/** Le joueur en attente redemande l'e-mail (adresse inchangée) : nouveau lien, l'ancien ne vaut plus. */
export async function renvoyerConsentement(j: Jeu, envoyer: EnvoyerEmail, joueurId: string, t: Minute, urlPublique: string) {
  const d = verifier(
    await j.db.from("consentements").select("*, joueurs!inner(pseudo, compte)").eq("joueur_id", joueurId).maybeSingle(),
    "Lecture du consentement",
  ) as LigneConsentement | null;
  if (!d || d.joueurs.compte !== "attente_consentement") throw new ErreurJeu(409, "sans_attente", "Aucune demande d'accord en attente.");
  const { consentementRenvoiMin, consentementEnvoisMax, consentementValiditeJours } = j.p.inscription;
  if (d.envois >= consentementEnvoisMax)
    throw new ErreurJeu(429, "trop_d_envois", "Trop d'e-mails envoyés. Demande à ton parent de vérifier ses courriers indésirables.");
  const attente = Math.ceil(Date.parse(d.envoye_le) / 60_000 + consentementRenvoiMin - t);
  if (attente > 0)
    throw new ErreurJeu(429, "renvoi_trop_tot", `Attends encore ${attente} min avant de renvoyer l'e-mail.`, { attenteMin: attente });
  const jeton = nouveauJeton();
  verifier(
    await j.db
      .from("consentements")
      .update({ jeton_hash: hacher(jeton), expire_le: iso(t + consentementValiditeJours * 1440), envoye_le: iso(t), envois: d.envois + 1 })
      .eq("joueur_id", joueurId),
    "Nouveau lien de consentement",
  );
  try {
    await envoyer(emailConsentement(d.email_parent, d.joueurs.pseudo, `${urlPublique}/consentement/${jeton}`, j));
  } catch (e) {
    console.error("Consentement :", e);
    throw new ErreurJeu(503, "email", "L'e-mail pour ton parent n'a pas pu partir. Réessaie dans un instant.");
  }
  return { compte: "attente_consentement" as const, emailParent: masquerEmail(d.email_parent) };
}

async function demande(j: Jeu, jeton: string): Promise<LigneConsentement | null> {
  if (!FORMAT_JETON.test(jeton)) return null;
  return verifier(
    await j.db.from("consentements").select("*, joueurs!inner(pseudo, compte)").eq("jeton_hash", hacher(jeton)).maybeSingle(),
    "Lecture du consentement",
  ) as LigneConsentement | null;
}

/**
 * Page ouverte par le parent depuis l'e-mail. L'accord se donne par un bouton (POST) et jamais à
 * l'ouverture du lien : les messageries ouvrent parfois les liens toutes seules pour les analyser.
 */
export async function pageConsentement(j: Jeu, jeton: string, t: Minute): Promise<{ statut: number; html: string }> {
  const d = await demande(j, jeton);
  if (!d) return { statut: 404, html: page("Lien inconnu", "<p>Ce lien n'est pas (ou plus) valable. Si ton enfant a renvoyé l'e-mail, utilise le plus récent.</p>") };
  if (d.valide_le) return { statut: 200, html: page("Accord déjà donné", `<p>Le compte de <b>${echapper(d.joueurs.pseudo)}</b> est actif. Merci !</p>`) };
  if (Date.parse(d.expire_le) / 60_000 < t) return { statut: 410, html: pageExpiree() };
  return {
    statut: 200,
    html: page(
      `Accord pour ${echapper(d.joueurs.pseudo)}`,
      `${presentation(d.joueurs.pseudo)}
      <form method="post"><button type="submit">J'accepte que mon enfant joue à Kilomania</button></form>
      <p class="petit">Sans réponse, le compte reste bloqué et ne contient aucune donnée de jeu.</p>`,
    ),
  };
}

/** Le parent valide : le compte « jeune » devient actif et le coureur est créé au point zéro. */
export async function validerConsentement(j: Jeu, jeton: string, t: Minute): Promise<{ statut: number; html: string }> {
  const d = await demande(j, jeton);
  if (!d) return pageConsentement(j, jeton, t);
  if (d.valide_le) return pageConsentement(j, jeton, t);
  if (Date.parse(d.expire_le) / 60_000 < t) return { statut: 410, html: pageExpiree() };
  // Un seul passage gagne (double clic, deux onglets) : la mise à jour est conditionnée à valide_le nul.
  const pris = verifier(
    await j.db.from("consentements").update({ valide_le: iso(t) }).eq("joueur_id", d.joueur_id).is("valide_le", null).select("joueur_id"),
    "Validation du consentement",
  ) as { joueur_id: string }[];
  if (pris.length) {
    try {
      await creerCoureur(j, d.joueur_id, d.decalage_horaire_min, t);
      verifier(await j.db.from("joueurs").update({ compte: "jeune" }).eq("id", d.joueur_id), "Activation du compte jeune");
    } catch (e) {
      // Rien d'activé à moitié : le parent pourra recliquer.
      await j.db.from("coureurs").delete().eq("joueur_id", d.joueur_id);
      await j.db.from("consentements").update({ valide_le: null }).eq("joueur_id", d.joueur_id);
      throw e;
    }
  }
  return {
    statut: 200,
    html: page("Merci !", `<p>Le compte de <b>${echapper(d.joueurs.pseudo)}</b> est actif : son coureur l'attend au point zéro, devant Notre-Dame de Paris.</p>`),
  };
}

// ---------------------------------------------------------------------------
// Textes

function presentation(pseudo: string) {
  return `<p>Ton enfant veut jouer à <b>Kilomania</b>, un jeu de vélo à travers la France, sous le pseudo <b>${echapper(pseudo)}</b>.
      Comme il a moins de 15 ans, la loi demande ton accord.</p>
      <ul>
        <li>Nous gardons seulement son pseudo, la tranche d'âge et sa progression dans le jeu. Jamais de vrai nom ni de photo.</li>
        <li>Pour les inconnus, son coureur n'apparaît que comme un point anonyme, et il est absent des classements pays et monde.</li>
        <li>Tu peux retirer ton accord à tout moment en nous écrivant : le compte et ses données seront supprimés.</li>
      </ul>`;
}

function emailConsentement(to: string, pseudo: string, lien: string, j: Jeu) {
  const jours = j.p.inscription.consentementValiditeJours;
  return {
    to,
    subject: `Kilomania : ton accord pour le compte de ${pseudo}`,
    html: `<!doctype html><html lang="fr"><body style="font-family:sans-serif;max-width:560px">
      <h1>Kilomania</h1>${presentation(pseudo)}
      <p><a href="${lien}">Donner mon accord</a> (lien valable ${jours} jours).</p>
      <p style="color:#59636e">Si tu ne connais pas ce pseudo, ignore cet e-mail : aucun compte ne sera activé.</p>
    </body></html>`,
    text: `Ton enfant veut jouer à Kilomania sous le pseudo ${pseudo}. Comme il a moins de 15 ans, la loi demande ton accord.
Nous gardons seulement son pseudo, la tranche d'âge et sa progression. Pour les inconnus, il n'apparaît qu'anonymement, et il est absent des classements pays et monde.
Donner mon accord (lien valable ${jours} jours) : ${lien}
Si tu ne connais pas ce pseudo, ignore cet e-mail : aucun compte ne sera activé.`,
  };
}

const pageExpiree = () =>
  page("Lien expiré", "<p>Ce lien a expiré. Demande à ton enfant de renvoyer l'e-mail depuis l'app : tu recevras un nouveau lien.</p>");

export const echapper = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function page(titre: string, corps: string) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titre} · Kilomania</title>
<style>body{font-family:-apple-system,system-ui,sans-serif;max-width:560px;margin:2rem auto;padding:0 1rem;color:#1f2328;line-height:1.5}
button,.bouton{display:inline-block;text-decoration:none;font:inherit;font-weight:700;color:#fff;background:#d1242f;border:0;border-radius:10px;padding:.8rem 1.2rem;cursor:pointer}
.petit{color:#59636e;font-size:.9rem}</style></head>
<body><h1>${titre}</h1>${corps}</body></html>`;
}
