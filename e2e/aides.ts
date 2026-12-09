// Outils des tests de bout en bout : la vraie pile (serveur de jeu, Supabase en ligne, GraphHopper, altitudes BD ALTI locales).
// Chaque test crée ses propres comptes et les supprime à la fin.
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createClient, isAuthRetryableFetchError, type SupabaseClient } from "@supabase/supabase-js";
import { creerServeur } from "../serveur/serveur.ts";

const RACINE = fileURLToPath(new URL("..", import.meta.url));
// Base Supabase locale (npm run e2e:base écrit .env.e2e), jamais le projet en ligne.
try {
  process.loadEnvFile(`${RACINE}.env.e2e`);
} catch {
  // variables déjà présentes, sinon refus ci-dessous
}

const DEMARRER = "Démarre Supabase local : npm run e2e:base (Docker doit tourner).";

function env(nom: string): string {
  const v = process.env[nom];
  if (!v) throw new Error(`${nom} manquant (.env.e2e). ${DEMARRER}`);
  return v;
}

const hote = new URL(env("SUPABASE_URL")).hostname;
if (hote !== "127.0.0.1" && hote !== "localhost")
  throw new Error(`Les tests de bout en bout ne tournent que sur Supabase local, pas sur ${hote}. ${DEMARRER}`);
try {
  await fetch(`${env("SUPABASE_URL")}/auth/v1/health`, { signal: AbortSignal.timeout(3000) });
} catch {
  throw new Error(`Supabase local ne répond pas sur ${env("SUPABASE_URL")}. ${DEMARRER}`);
}

const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const serveurs: Server[] = [];
/** Faux service d'e-mails partagé (voir fauxEmail). */
let boiteEmail: Promise<{ url: string; recus: EmailRecu[] }> | undefined;

/**
 * Serveur de jeu en mémoire, avec l'horloge de test ; routeur réel par défaut.
 * `surcharges` (« chemin=valeur ») : paramètres de jeu propres à ce serveur (météo forcée, etc.).
 */
export async function demarrerServeur(
  urlRouteur = process.env.GRAPHHOPPER_URL ?? "http://localhost:8989",
  surcharges: string[] = [],
  urlPush?: string,
  revenueCat?: { url: string; cle: string },
): Promise<string> {
  const s = creerServeur({
    urlPush,
    revenueCat,
    email: { url: (await fauxEmail()).url, cle: "cle-de-test", expediteur: "Kilomania <test@kilomania.test>" },
    supabaseUrl: env("SUPABASE_URL"),
    cleSecrete: env("SUPABASE_SECRET_KEY"),
    clePublique: env("SUPABASE_PUBLISHABLE_KEY"),
    urlRouteur,
    horlogeDeTest: true,
    surcharges,
  });
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  serveurs.push(s);
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
}

/** Faux routeur : répond comme GraphHopper quand aucun chemin cyclable ne relie les deux points. */
export async function routeurSansChemin(): Promise<string> {
  const s = createServer((_req, res) =>
    res
      .writeHead(400, { "content-type": "application/json" })
      .end(JSON.stringify({ message: "Connection between locations not found" })),
  );
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  serveurs.push(s);
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
}

const BASE = await demarrerServeur();

const comptes: string[] = [];
after(async () => {
  for (const id of comptes) await admin.auth.admin.deleteUser(id);
  for (const s of serveurs) s.close();
});

export interface Reponse<T = any> {
  statut: number;
  /** JSON décodé ; texte brut pour les autres types (fichier GPX, pages HTML). */
  corps: T;
  entetes: Headers;
}

export interface Joueur {
  id: string;
  /** Appel au serveur ; `maintenant` simule l'heure (ISO) pour avancer le temps sans attendre. */
  appel<T = any>(methode: "GET" | "POST", chemin: string, corps?: unknown, maintenant?: string): Promise<Reponse<T>>;
}

/**
 * Préparation seulement : retente un appel à Supabase Auth qui échoue sur le réseau (erreur que Supabase
 * marque « à retenter »). Toute autre erreur, et toute vérification des tests, reste inchangée.
 */
async function authAvecReprise<R extends { error: unknown }>(appel: () => Promise<R>, essais = 3): Promise<R> {
  for (let k = 1; ; k++) {
    const r = await appel();
    if (!isAuthRetryableFetchError(r.error) || k >= essais) return r;
    await new Promise((ok) => setTimeout(ok, 1000 * k));
  }
}

/** Nouveau compte Supabase (comme la session anonyme de l'app), supprimé après les tests. */
export async function nouveauCompte(base = BASE): Promise<Joueur> {
  const motDePasse = randomUUID();
  // Une adresse neuve à chaque essai : un essai coupé après la création ne bloque pas le suivant.
  let email = "";
  const cree = await authAvecReprise(() => {
    email = `e2e-${randomUUID()}@kilomania.test`;
    return admin.auth.admin.createUser({ email, password: motDePasse, email_confirm: true });
  });
  if (cree.error) throw cree.error;
  comptes.push(cree.data.user.id);
  const publique = createClient(env("SUPABASE_URL"), env("SUPABASE_PUBLISHABLE_KEY"), { auth: { persistSession: false } });
  const session = await authAvecReprise(() => publique.auth.signInWithPassword({ email, password: motDePasse }));
  if (session.error) throw session.error;
  return joueurDeSession(base, cree.data.user.id, session.data.session.access_token);
}

/** Téléphone neuf : session anonyme Supabase, exactement comme au premier lancement de l'app. */
export async function compteAnonyme(base = BASE): Promise<Joueur & { client: SupabaseClient }> {
  const client = createClient(env("SUPABASE_URL"), env("SUPABASE_PUBLISHABLE_KEY"), { auth: { persistSession: false } });
  const r = await authAvecReprise(() => client.auth.signInAnonymously());
  if (r.error || !r.data.session) throw r.error ?? new Error("Session anonyme absente");
  comptes.push(r.data.session.user.id);
  return { ...joueurDeSession(base, r.data.session.user.id, r.data.session.access_token), client };
}

/** Joueur qui appelle le serveur avec ce jeton (session d'un téléphone). */
export function joueurDeSession(base: string | undefined, id: string, jeton: string): Joueur {
  base ??= BASE;
  return {
    id,
    async appel(methode, chemin, corps, maintenant) {
      const r = await fetch(base + chemin, {
        method: methode,
        headers: {
          authorization: `Bearer ${jeton}`,
          "content-type": "application/json",
          ...(maintenant ? { "x-kilomania-maintenant": maintenant } : {}),
        },
        body: corps === undefined ? undefined : JSON.stringify(corps),
      });
      const texte = await r.text();
      const json = (r.headers.get("content-type") ?? "").startsWith("application/json");
      return { statut: r.status, corps: json ? JSON.parse(texte) : texte, entetes: r.headers };
    },
  };
}

/** Cycliste choisi à l'inscription quand le test ne porte pas dessus (phase 9). */
export const CYCLISTE = { genre: "homme", prenom: "Raymond", maillot: "rouge", velo: "route" } as const;

/** Corps de POST /joueur : un adulte avec un cycliste par défaut, complété par `b` (pseudo, fuseau…). */
export const inscription = (b: Record<string, unknown>) => ({ cycliste: CYCLISTE, trancheAge: "18plus", ...b });

export const pseudoUnique = () => `e2e_${randomUUID().slice(0, 8)}`;

/** Lignes d'étapes du coureur d'un joueur (contrôle direct en base). */
/** Nombre de coureurs du joueur en base (0 tant qu'un moins de 15 ans attend l'accord parental). */
export async function coureursEnBase(joueurId: string) {
  const { count, error } = await admin.from("coureurs").select("id", { count: "exact", head: true }).eq("joueur_id", joueurId);
  if (error) throw error;
  return count ?? 0;
}

export async function etapesEnBase(joueurId: string) {
  const { data: c } = await admin.from("coureurs").select("id").eq("joueur_id", joueurId).single();
  const { data } = await admin.from("etapes").select("id, statut").eq("coureur_id", c!.id);
  return data ?? [];
}

/** Notre-Dame de Paris, point zéro des routes de France. */
export const POINT_ZERO = { lon: 2.348787, lat: 48.853402 };

/** Distance en mètres (haversine), pour les vérifications de position. */
export function distanceM(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.sqrt(h));
}

/** Distance d'un point à une polyligne (m), pour vérifier que le coureur est sur le tracé. */
export function distanceAuTrace(p: { lon: number; lat: number }, points: [number, number, ...number[]][]): number {
  const kx = Math.cos((p.lat * Math.PI) / 180) * 111_320;
  const ky = 110_540;
  let min = Infinity;
  for (let i = 1; i < points.length; i++) {
    const ax = (points[i - 1][0] - p.lon) * kx;
    const ay = (points[i - 1][1] - p.lat) * ky;
    const bx = (points[i][0] - p.lon) * kx;
    const by = (points[i][1] - p.lat) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const f = l2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2));
    min = Math.min(min, Math.hypot(ax + f * dx, ay + f * dy));
  }
  return min;
}

/** Instant de départ des tests de trajet : un mardi d'avril à 9 h, heure de Paris (coureur éveillé). */
export const T0 = Date.parse("2027-04-06T07:00:00Z");
export const iso = (ms: number) => new Date(ms).toISOString();

/** Joueur créé à `t0` (T0 par défaut, heure de Paris) avec un aperçu vers une ville (code INSEE). */
export async function joueurAvecApercu(codeVille: string, t0 = T0, base?: string) {
  const j = await nouveauCompte(base);
  const cree = await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(t0));
  if (cree.statut !== 200) throw new Error(JSON.stringify(cree.corps));
  const apercu = await j.appel("POST", "/etapes/apercu", { ville: codeVille }, iso(t0));
  return { j, apercu };
}

/** Reims (INSEE 51454) : étape d'environ 156 km, assez longue pour vider l'énergie (100 % ≈ 100 km). */
export const REIMS = "51454";

/** Joueur dont le coureur roule vers Reims depuis T0. */
export async function coureurEnRoute(t0 = T0) {
  const { j, apercu } = await joueurAvecApercu(REIMS, t0);
  if (apercu.statut !== 200) throw new Error(JSON.stringify(apercu.corps));
  const v = await j.appel("POST", `/etapes/${apercu.corps.id}/valider`, undefined, iso(t0));
  if (v.statut !== 200) throw new Error(JSON.stringify(v.corps));
  return j;
}

/** Avance le temps par pas de `pasMin` jusqu'à ce que `cond` soit vraie (au plus `maxH` heures). */
export async function jusqua(j: Joueur, depuis: number, cond: (etat: any) => boolean, pasMin = 15, maxH = 16) {
  for (let t = depuis; t <= depuis + maxH * 3_600_000; t += pasMin * 60_000) {
    const r = await j.appel("GET", "/etat", undefined, iso(t));
    if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
    if (cond(r.corps)) return { t, etat: r.corps };
  }
  throw new Error(`condition jamais atteinte en ${maxH} h`);
}

export const action = (j: Joueur, corps: unknown, t: number) => j.appel("POST", "/actions", corps, iso(t));

/** Heure de Paris (UTC+2 en avril 2027) → instant UTC en ms, le jour de T0 (+ `jours`). */
export const heureParis = (h: number, min = 0, jours = 0) => Date.parse("2027-04-06T00:00:00Z") + ((h - 2) * 60 + min) * 60_000 + jours * 86_400_000;

/** Ajoute une étape en file vers une ville ; renvoie l'aperçu (validé si `valider`). */
export async function enFile(j: Joueur, ville: string, t: number) {
  const a = await j.appel("POST", "/etapes/apercu", { ville, mode: "file" }, iso(t));
  if (a.statut !== 200) return a;
  return j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(t));
}

export const VERSAILLES = "78646";
export const RAMBOUILLET = "78517";
export const CHARTRES = "28085";
export const DREUX = "28134";
export const EVREUX = "27229";

/** Coureur parti vers Versailles à T0, avec une file vers Rambouillet, Chartres et Dreux. */
export async function coureurAvecFile() {
  const { j, apercu } = await joueurAvecApercu(VERSAILLES);
  if (apercu.statut !== 200) throw new Error(JSON.stringify(apercu.corps));
  await j.appel("POST", `/etapes/${apercu.corps.id}/valider`, undefined, iso(T0));
  for (const v of [RAMBOUILLET, CHARTRES, DREUX]) {
    const r = await enFile(j, v, T0);
    if (r.statut !== 200) throw new Error(`${v} : ${JSON.stringify(r.corps)}`);
  }
  return j;
}

/**
 * Place un coureur sans étape à un point de la carte (préparation de test : il y serait arrivé par la route).
 * Sert aux scénarios de cols : aucun col catégorisé autour de Paris.
 */
export async function placerCoureurEnVille(joueurId: string, code: string) {
  // Même point que l'arrivée d'une étape vers cette ville : les allers suivants prennent la même route.
  const { data, error } = await admin.rpc("ville_coord", { code_ville: code });
  if (error || !data?.[0]) throw error ?? new Error(`ville ${code} inconnue`);
  const maj = await admin.from("coureurs").update({ lon: data[0].lon, lat: data[0].lat }).eq("joueur_id", joueurId);
  if (maj.error) throw maj.error;
}

/** Morvan : Arleuf → Château-Chinon monte un col catégorisé ; le retour le redescend. */
export const ARLEUF = "58010";
export const CHATEAU_CHINON = "58062";

/** Fait une étape vers une ville et attend l'arrivée ; renvoie l'état juste avant le départ, à l'arrivée et l'heure. */
export async function etapeComplete(j: Joueur, ville: string, t: number) {
  const a = await j.appel("POST", "/etapes/apercu", { ville }, iso(t));
  if (a.statut !== 200) throw new Error(JSON.stringify(a.corps));
  const avant = (await j.appel("GET", "/etat", undefined, iso(t))).corps;
  const v = await j.appel("POST", `/etapes/${a.corps.id}/valider`, undefined, iso(t));
  if (v.statut !== 200) throw new Error(JSON.stringify(v.corps));
  const fin = Date.parse(v.corps.etape.arriveePrevue) + 5 * 60_000;
  const apres = (await j.appel("GET", "/etat", undefined, iso(fin))).corps;
  if (apres.etape !== null) throw new Error(`pas encore arrivé à ${iso(fin)}`);
  return { etape: v.corps.etape, avant, apres, t: fin + 11 * 60_000 };
}

/** Préparation de test : modifie l'état d'un coureur en base (comme s'il avait déjà beaucoup roulé). */
export async function modifierEtat(joueurId: string, f: (etat: any) => any) {
  const { data, error } = await admin.from("coureurs").select("etat, version").eq("joueur_id", joueurId).single();
  if (error) throw error;
  const maj = await admin.from("coureurs").update({ etat: f(data.etat), version: data.version + 1 }).eq("joueur_id", joueurId);
  if (maj.error) throw maj.error;
}

// ---------------------------------------------------------------------------
// Notifications push

export interface MessagePush {
  to: string;
  title: string;
  body: string;
  data: { type: string; envoi: string };
}

/** Faux service push d'Expo : garde les messages reçus, répond comme Expo (un ticket « ok » par message). */
export async function fauxPush() {
  const recus: MessagePush[] = [];
  const s = createServer((req, res) => {
    let brut = "";
    req.on("data", (c) => (brut += c));
    req.on("end", () => {
      const lot = JSON.parse(brut) as MessagePush[];
      recus.push(...lot);
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: lot.map(() => ({ status: "ok", id: randomUUID() })) }));
    });
  });
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  serveurs.push(s);
  return { url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, recus };
}

/** Serveur de jeu branché sur un faux service push. */
export async function serveurAvecPush(surcharges: string[] = []) {
  const push = await fauxPush();
  const base = await demarrerServeur(undefined, surcharges, push.url);
  return { base, push };
}

/** Joueur inscrit à `t0` (heure de Paris) dont l'appareil est enregistré pour le push. */
export async function joueurAvecPush(base: string, t0 = T0) {
  const j = await nouveauCompte(base);
  const cree = await j.appel("POST", "/joueur", inscription({ pseudo: pseudoUnique(), decalageHoraireMin: 120 }), iso(t0));
  if (cree.statut !== 200) throw new Error(JSON.stringify(cree.corps));
  const jeton = `ExponentPushToken[${randomUUID()}]`;
  const r = await j.appel("POST", "/appareils", { jeton });
  if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
  return { j, jeton };
}

/**
 * Fait tourner le distributeur de `depuis` à `jusqua`, toutes les `pasMin` minutes, comme la tâche
 * minute du serveur ; renvoie les messages reçus par l'appareil, avec l'heure de la distribution.
 */
export async function distribuerJusqua(
  j: Joueur,
  push: { recus: MessagePush[] },
  jeton: string,
  depuis: number,
  jusqua: number,
  pasMin = 5,
  /** Arrête la distribution dès qu'un message de ce type est reçu (l'état du coureur reste à cet instant). */
  jusquAuType?: string,
) {
  const recus: (MessagePush & { recuA: number })[] = [];
  for (let t = depuis; t <= jusqua; t += pasMin * 60_000) {
    const avant = push.recus.length;
    const r = await j.appel("POST", "/test/distribuer", undefined, iso(t));
    if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
    for (const m of push.recus.slice(avant)) if (m.to === jeton) recus.push({ ...m, recuA: t });
    if (jusquAuType && recus.some((m) => m.data.type === jusquAuType)) break;
  }
  return recus;
}

/** Préparation de test : notifications déjà envoyées au joueur (par exemple 6 de fierté ce jour-là). */
export async function notificationsDejaEnvoyees(joueurId: string, envois: { t: number; type: string; niveau: string }[]) {
  const { data: c, error } = await admin.from("coureurs").select("id").eq("joueur_id", joueurId).single();
  if (error) throw error;
  const minute = (ms: number) => Math.floor(ms / 60_000);
  const r = await admin.from("notifications").insert(
    envois.map((e) => ({
      coureur_id: c!.id,
      envoi_t: minute(e.t),
      envoyee_t: minute(e.t),
      type: e.type,
      niveau: e.niveau,
      titre: "Déjà envoyée",
      texte: "Préparation de test",
      faits: [],
    })),
  );
  if (r.error) throw r.error;
}

export const MONTSAUCHE = "58180";
export const SAULIEU = "21584";

// ---------------------------------------------------------------------------
// E-mails (consentement parental)

export interface EmailRecu {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
}

/** Faux service d'e-mails (API de Resend), partagé par tous les serveurs de test : garde les e-mails reçus. */
export function fauxEmail() {
  boiteEmail ??= (async () => {
    const recus: EmailRecu[] = [];
    const s = createServer((req, res) => {
      let brut = "";
      req.on("data", (c) => (brut += c));
      req.on("end", () => {
        if (req.headers.authorization !== "Bearer cle-de-test") return void res.writeHead(401).end();
        recus.push(JSON.parse(brut) as EmailRecu);
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ id: randomUUID() }));
      });
    });
    await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
    serveurs.push(s);
    return { url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, recus };
  })();
  return boiteEmail;
}

/** E-mails reçus par `adresse`, dans l'ordre d'arrivée. */
export async function emailsPour(adresse: string) {
  return (await fauxEmail()).recus.filter((e) => e.to.includes(adresse));
}

/** Lien de consentement contenu dans un e-mail (version texte). */
export function lienConsentement(e: EmailRecu): string {
  const m = /https?:\/\/\S+\/consentement\/[A-Za-z0-9_-]{43}/.exec(e.text);
  if (!m) throw new Error(`Pas de lien de consentement dans : ${e.text}`);
  return m[0];
}

export const emailParentUnique = () => `parent-${randomUUID().slice(0, 8)}@kilomania.test`;

/** Passe un compte en « jeune » actif, comme après l'accord du parent (phase 9), sans le parcours d'e-mail. */
export async function rendreJeune(joueurId: string) {
  const maj = await admin.from("joueurs").update({ compte: "jeune" }).eq("id", joueurId);
  if (maj.error) throw maj.error;
}
