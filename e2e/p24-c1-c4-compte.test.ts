// P24-C1 : unités en miles, distances et vitesses affichées en miles (réglage enregistré, renvoyé par le serveur).
// P24-C2 : connexion sur un nouveau téléphone par code e-mail : même coureur, même position, même solde.
// P24-C3 : suppression demandée : confirmation, plus de connexion ailleurs, disparu des classements et de la carte ;
//          effacement définitif après 7 jours.
// P24-C4 : suppression annulée : compte intact.
//
// Une semaine tirée au hasard dans les années 2030 : les classements de cette semaine ne contiennent
// que les joueurs de ce test.
import assert from "node:assert/strict";
import { test } from "node:test";
import { semaineDe } from "../moteur/semaine.ts";
import type { VueCompte } from "../serveur/compte.ts";
import type { VueClassement } from "../serveur/classements.ts";
import { createClient } from "@supabase/supabase-js";
import { compteAnonyme, coureursEnBase, emailsPour, inscription, iso, joueurDeSession, nouveauCompte, pseudoUnique, REIMS, type Joueur } from "./aides.ts";

const H = 3_600_000;
const JOUR = 24 * H;

function lundiAuHasard(): number {
  const t = Date.parse("2032-01-07T12:00:00Z") + Math.floor(Math.random() * 500) * 7 * JOUR;
  return semaineDe(t / 60_000).debut * 60_000 + 9 * H;
}

async function inscrire(j: Joueur, t: number): Promise<string> {
  const pseudo = pseudoUnique();
  const r = await j.appel("POST", "/joueur", inscription({ pseudo, decalageHoraireMin: 60, pays: "FR" }), iso(t));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  return pseudo;
}

async function rouler(j: Joueur, t: number) {
  const a = await j.appel("POST", "/etapes/apercu", { ville: REIMS }, iso(t));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  const v = await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(t));
  assert.equal(v.statut, 200, JSON.stringify(v.corps));
}

/** Code (6 à 8 chiffres) du dernier e-mail reçu par `email`. */
async function dernierCode(email: string): Promise<string> {
  const recus = await emailsPour(email);
  assert.ok(recus.length > 0, `aucun e-mail pour ${email}`);
  const code = /\b(\d{6,8})\b/.exec(recus.at(-1)!.text)?.[1];
  assert.ok(code, recus.at(-1)!.text);
  return code;
}

/** Rattache `email` au compte du téléphone `j` (code reçu par e-mail). */
async function rattacher(j: Joueur, email: string, t: number) {
  const d = await j.appel<VueCompte>("POST", "/compte/email", { email }, iso(t));
  assert.equal(d.statut, 200, JSON.stringify(d.corps));
  assert.equal(d.corps.emailEnAttente, email);
  const code = await dernierCode(email);
  const faux = await j.appel("POST", "/compte/email/valider", { code: code === "000000" ? "111111" : "000000" }, iso(t));
  assert.equal(faux.corps.code, "code_faux");
  const v = await j.appel<VueCompte>("POST", "/compte/email/valider", { code }, iso(t));
  assert.equal(v.statut, 200, JSON.stringify(v.corps));
  assert.equal(v.corps.email, email);
}

/** Nouveau téléphone : session anonyme, code demandé, vérifié auprès de Supabase Auth. */
async function seConnecter(email: string, t: number) {
  const tel = await compteAnonyme();
  const avant = (await emailsPour(email)).length;
  const d = await tel.appel("POST", "/connexion/code", { email }, iso(t));
  assert.equal(d.statut, 200, JSON.stringify(d.corps));
  const recus = await emailsPour(email);
  if (recus.length === avant) return { tel, connecte: null };
  const v = await tel.client.auth.verifyOtp({ email, token: await dernierCode(email), type: "email" });
  assert.equal(v.error, null, v.error?.message);
  return { tel, connecte: v.data.session };
}

async function classementMonde(j: Joueur, t: number): Promise<VueClassement> {
  const r = await j.appel<VueClassement>("GET", "/classements?portee=monde&mesure=km", undefined, iso(t));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  return r.corps;
}

test("P24-C1 : unités en miles, enregistrées sur le compte", async () => {
  const j = await nouveauCompte();
  const t = lundiAuHasard();
  await inscrire(j, t);
  assert.equal((await j.appel("GET", "/etat", undefined, iso(t))).corps.joueur.unites, "km");
  const r = await j.appel<VueCompte>("POST", "/compte/unites", { unites: "mi" }, iso(t));
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal(r.corps.unites, "mi");
  assert.equal((await j.appel("GET", "/etat", undefined, iso(t))).corps.joueur.unites, "mi");
  assert.equal((await j.appel("POST", "/compte/unites", { unites: "pieds" }, iso(t))).statut, 400);
});

test("P24-C2 : sur un nouveau téléphone, même coureur, même position, même solde", async () => {
  const t = lundiAuHasard();
  const tel1 = await compteAnonyme();
  await inscrire(tel1, t);
  await rouler(tel1, t);
  const email = `e2e-${pseudoUnique()}@kilomania.test`;
  await rattacher(tel1, email, t);
  const t2 = t + 2 * H;
  const sur1 = (await tel1.appel("GET", "/etat", undefined, iso(t2))).corps;

  const { connecte } = await seConnecter(email, t2);
  assert.ok(connecte, "code de connexion reçu");
  assert.equal(connecte.user.id, tel1.id, "même compte");
  const sur2 = (await joueurDeSession(undefined, tel1.id, connecte.access_token).appel("GET", "/etat", undefined, iso(t2))).corps;
  assert.equal(sur2.joueur.pseudo, sur1.joueur.pseudo);
  assert.deepEqual(sur2.coureur.position, sur1.coureur.position);
  assert.equal(sur2.coureur.pignons, sur1.coureur.pignons);
  assert.equal(sur2.coureur.distanceM, sur1.coureur.distanceM);

  // Une adresse sans compte : même réponse, aucun e-mail (rien ne dit si l'adresse a un compte).
  const inconnue = `e2e-${pseudoUnique()}@kilomania.test`;
  const r = await (await compteAnonyme()).appel("POST", "/connexion/code", { email: inconnue }, iso(t2));
  assert.equal(r.statut, 200);
  assert.deepEqual(await emailsPour(inconnue), []);
});

test("P24-C3, C4 : suppression demandée puis annulée ; puis effacée après 7 jours", async () => {
  const t0 = lundiAuHasard();
  const tel1 = await compteAnonyme();
  const ami = await nouveauCompte();
  const pseudo = await inscrire(tel1, t0);
  await inscrire(ami, t0);
  const code = (await tel1.appel("GET", "/amis", undefined, iso(t0))).corps.code;
  assert.equal((await ami.appel("POST", "/amis", { code }, iso(t0))).statut, 200);
  await rouler(tel1, t0);
  await rouler(ami, t0);
  const email = `e2e-${pseudoUnique()}@kilomania.test`;
  await rattacher(tel1, email, t0);
  const t = t0 + 2 * H;
  for (const x of [tel1, ami]) await x.appel("GET", "/etat", undefined, iso(t));
  assert.ok((await classementMonde(ami, t)).lignes.some((l) => l.pseudo === pseudo));
  assert.ok((await ami.appel("GET", "/connus", undefined, iso(t))).corps.connus.some((c: { pseudo: string }) => c.pseudo === pseudo));
  const avant = (await tel1.appel("GET", "/etat", undefined, iso(t))).corps;

  // Un deuxième téléphone connecté au même compte.
  const { connecte } = await seConnecter(email, t);
  assert.ok(connecte);
  const tel2 = joueurDeSession(undefined, tel1.id, connecte.access_token);
  assert.equal((await tel2.appel("GET", "/etat", undefined, iso(t))).statut, 200);

  // C3 : demande confirmée par le serveur, avec la date d'effacement.
  const d = await tel1.appel<VueCompte>("POST", "/compte/suppression", undefined, iso(t));
  assert.equal(d.statut, 200, JSON.stringify(d.corps));
  assert.equal(Date.parse(d.corps.suppression!.effacementLe), t + 7 * JOUR);
  // Plus de jeu, ni sur ce téléphone ni sur l'autre (déconnecté).
  const bloque = await tel1.appel("GET", "/etat", undefined, iso(t));
  assert.equal(bloque.statut, 410);
  assert.equal(bloque.corps.code, "suppression_demandee");
  assert.equal((await tel2.appel("GET", "/etat", undefined, iso(t))).statut, 410);
  const refresh = await createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } }).auth.refreshSession({
    refresh_token: connecte.refresh_token,
  });
  assert.ok(refresh.error, "l'autre téléphone ne peut plus rafraîchir sa session");
  // Plus de connexion depuis un nouveau téléphone : aucun code envoyé (une minute plus tard : délai entre deux codes).
  assert.equal((await seConnecter(email, t + 60_000)).connecte, null);
  // Disparu du classement monde, de la carte et de la liste d'amis de son ami.
  assert.ok(!(await classementMonde(ami, t)).lignes.some((l) => l.pseudo === pseudo));
  assert.ok(!(await ami.appel("GET", "/connus", undefined, iso(t))).corps.connus.some((c: { pseudo: string }) => c.pseudo === pseudo));
  assert.ok(!(await ami.appel("GET", "/amis", undefined, iso(t))).corps.amis.some((a: { pseudo: string }) => a.pseudo === pseudo));

  // C4 : annulée (depuis ce téléphone) : compte intact, de retour pour les autres.
  const a = await tel1.appel<VueCompte>("POST", "/compte/suppression/annuler", undefined, iso(t + JOUR));
  assert.equal(a.statut, 200, JSON.stringify(a.corps));
  assert.equal(a.corps.suppression, null);
  const apres = (await tel1.appel("GET", "/etat", undefined, iso(t))).corps;
  assert.equal(apres.joueur.pseudo, avant.joueur.pseudo);
  assert.equal(apres.coureur.pignons, avant.coureur.pignons);
  assert.equal(apres.coureur.distanceM, avant.coureur.distanceM);
  assert.ok((await classementMonde(ami, t)).lignes.some((l) => l.pseudo === pseudo));
  assert.ok((await ami.appel("GET", "/amis", undefined, iso(t))).corps.amis.some((x: { pseudo: string }) => x.pseudo === pseudo));
  // Le délai écoulé ne touche pas un compte qui a annulé.
  assert.equal((await tel1.appel("POST", "/test/purger", undefined, iso(t + 8 * JOUR))).corps.effaces, 0);

  // Nouvelle demande, délai écoulé : le compte et ses données sont effacés.
  assert.equal((await tel1.appel("POST", "/compte/suppression", undefined, iso(t))).statut, 200);
  assert.equal((await tel1.appel("POST", "/test/purger", undefined, iso(t + 7 * JOUR - 60_000))).corps.effaces, 0, "pas avant 7 jours");
  assert.equal((await tel1.appel("POST", "/test/purger", undefined, iso(t + 7 * JOUR))).corps.effaces, 1);
  assert.equal(await coureursEnBase(tel1.id), 0, "coureur effacé");
  assert.equal((await seConnecter(email, t + 7 * JOUR)).connecte, null, "plus de compte à cette adresse");
});
