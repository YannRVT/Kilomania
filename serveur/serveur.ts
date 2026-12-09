// Serveur de jeu HTTP : l'app n'envoie que des intentions, le serveur décide.
// Lancement : npm run serveur (lit .env.local).
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { join } from "node:path";
import { creerMeteo } from "../moteur/meteo.ts";
import { creerAltitudes } from "./altitudes.ts";
import { chargerParametres } from "../simulateur/parametres.ts";
import { envoyeurResend, URL_RESEND, type EnvoyerEmail } from "./email.ts";
import { boutique, synchroniserAchats, URL_REVENUECAT, type RevenueCat } from "./achats.ts";
import { porterCosmetique, vueCosmetiques } from "./cosmetiques.ts";
import { annulerSuppression, demanderConnexion, demanderRattachement, demanderSuppression, purgerComptes, reglerUnites, validerRattachement, vueCompte } from "./compte.ts";
import { vueGarage } from "./garage.ts";
import { exporterGpx, Fichier, partage, stats } from "./stats.ts";
import { ajouterAmi, invitation, pageInvitation, retirerAmi, vueAmis } from "./amis.ts";
import { choisirDirection } from "./premiere-semaine.ts";
import { vueLigue } from "./ligues.ts";
import { rafraichirClassements, vueClassement } from "./classements.ts";
import { palmares } from "./palmares.ts";
import { connus, peloton } from "./peloton.ts";
import { calqueMeteo } from "./calque-meteo.ts";
import { creerJoueur, optionsInscription, pageConsentement, renvoyerConsentement, validerConsentement } from "./inscription.ts";
import { agir, apercu, choisirMaillot, ErreurJeu, profil, retirer, valider, villesProches, vue, type Jeu } from "./jeu.ts";
import {
  distribuer,
  enregistrerAppareil,
  pousserExpo,
  reglerNotifications,
  reprogrammer,
  vueNotifications,
  type Pousser,
} from "./notifications.ts";

const RACINE = fileURLToPath(new URL("..", import.meta.url));

export interface Options {
  supabaseUrl: string;
  cleSecrete: string;
  clePublique: string;
  urlRouteur: string;
  /** Autorise l'en-tête x-kilomania-maintenant (tests de bout en bout uniquement). */
  horlogeDeTest: boolean;
  /** Surcharges de paramètres « chemin=valeur » (tests de bout en bout uniquement). */
  surcharges?: string[];
  /** Dossier des dalles d'altitude (npm run import-altitudes). Par défaut : BDALTI_DOSSIER, sinon donnees/bdalti/dalles. */
  dossierAltitudes?: string;
  /** Service push (API d'Expo par défaut ; un faux service dans les tests de bout en bout). */
  urlPush?: string;
  /** E-mails : API de Resend par défaut (un faux service dans les tests), clé RESEND_API_KEY. */
  email?: { url?: string; cle?: string; expediteur?: string };
  /** Adresse publique du serveur, pour les liens des e-mails. Par défaut : l'hôte de la requête. */
  urlPublique?: string;
  /** Vérification des achats : API de RevenueCat par défaut (un faux service dans les tests), clé REVENUECAT_SECRET_KEY. */
  revenueCat?: { url?: string; cle?: string };
}

/** Réponse HTML (pages ouvertes par un parent depuis un e-mail) plutôt que JSON. */
class Html {
  readonly statut: number;
  readonly html: string;
  constructor(statut: number, html: string) {
    this.statut = statut;
    this.html = html;
  }
}

const URL_PUSH_EXPO = "https://exp.host/--/api/v2/push/send";

export function creerServeur(o: Options) {
  const db = createClient(o.supabaseUrl, o.cleSecrete, { auth: { persistSession: false, autoRefreshToken: false } });
  const p = chargerParametres({ surcharges: o.surcharges });
  // Une seule météo pour tout le monde : même zone et même heure, même temps pour tous les joueurs.
  const jeu: Jeu = {
    db,
    p,
    urlRouteur: o.urlRouteur,
    meteo: creerMeteo(p.meteo.graineServeur, p),
    altitudes: creerAltitudes(o.dossierAltitudes ?? process.env.BDALTI_DOSSIER ?? join(RACINE, "donnees/bdalti/dalles")),
  };
  const jetons = new Map<string, { id: string; expire: number }>();
  const pousser: Pousser = pousserExpo(o.urlPush ?? URL_PUSH_EXPO);
  const envoyer: EnvoyerEmail = envoyeurResend({
    url: o.email?.url ?? URL_RESEND,
    cle: o.email?.cle,
    expediteur: o.email?.expediteur ?? "Kilomania <onboarding@resend.dev>",
  });
  const revenueCat: RevenueCat = { url: o.revenueCat?.url ?? URL_REVENUECAT, cle: o.revenueCat?.cle };
  const urlPublique = (req: IncomingMessage) => o.urlPublique ?? `http://${req.headers.host}`;

  async function joueur(req: IncomingMessage): Promise<string> {
    const jeton = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
    if (!jeton) throw new ErreurJeu(401, "non_connecte", "Connexion requise.");
    const connu = jetons.get(jeton);
    if (connu && connu.expire > Date.now()) return connu.id;
    const { data, error } = await db.auth.getUser(jeton);
    if (error || !data.user) throw new ErreurJeu(401, "non_connecte", "Session expirée : reconnecte-toi.");
    jetons.set(jeton, { id: data.user.id, expire: Date.now() + 60_000 });
    return data.user.id;
  }

  function maintenant(req: IncomingMessage): number {
    const force = req.headers["x-kilomania-maintenant"];
    if (o.horlogeDeTest && typeof force === "string") {
      const ms = Date.parse(force);
      if (Number.isNaN(ms)) throw new ErreurJeu(400, "horloge", "En-tête x-kilomania-maintenant invalide.");
      return Math.floor(ms / 60_000);
    }
    return Math.floor(Date.now() / 60_000);
  }

  async function corps(req: IncomingMessage): Promise<unknown> {
    let brut = "";
    for await (const morceau of req) {
      brut += morceau;
      if (brut.length > 100_000) throw new ErreurJeu(413, "trop_gros", "Requête trop volumineuse.");
    }
    if (!brut) return {};
    try {
      return JSON.parse(brut);
    } catch {
      throw new ErreurJeu(400, "json", "Corps JSON invalide.");
    }
  }

  /**
   * Après tout ce qui fait avancer ou modifie le coureur, on recalcule ses notifications à venir
   * (un gel avalé annule « énergie basse »). Un échec ici ne doit pas faire échouer l'action du joueur.
   */
  async function programmeAJour<T>(id: string, t: number, action: Promise<T>): Promise<T> {
    const resultat = await action;
    await reprogrammer(jeu, id, t).catch((e) => console.error("Notifications :", e));
    return resultat;
  }

  async function router(req: IncomingMessage): Promise<unknown> {
    const url = new URL(req.url ?? "/", "http://serveur");
    const route = `${req.method} ${url.pathname}`;
    if (route === "GET /sante") return { ok: true };
    if (route === "GET /config") return { supabaseUrl: o.supabaseUrl, clePublique: o.clePublique };
    if (route === "GET /inscription") return optionsInscription(jeu);
    // Page du lien de partage d'un ami : publique, elle ouvre l'app.
    const ami = /^GET \/ami\/([^/]+)$/.exec(route);
    if (ami) {
      const r = await pageInvitation(jeu, decodeURIComponent(ami[1]));
      return new Html(r.statut, r.html);
    }
    // Pages du parent (lien de l'e-mail) : sans connexion, le jeton fait foi.
    const lien = /^(GET|POST) \/consentement\/([^/]+)$/.exec(route);
    if (lien && lien[2] !== "renvoyer") {
      const t = maintenant(req);
      const r = lien[1] === "GET" ? await pageConsentement(jeu, lien[2], t) : await validerConsentement(jeu, lien[2], t);
      return new Html(r.statut, r.html);
    }
    const id = await joueur(req);
    const t = maintenant(req);
    if (route === "POST /joueur") {
      const b = (await corps(req)) as { decalageHoraireMin?: unknown };
      const decalage = typeof b.decalageHoraireMin === "number" && Math.abs(b.decalageHoraireMin) <= 14 * 60 ? b.decalageHoraireMin : 60;
      const r = await creerJoueur(jeu, envoyer, id, b, Math.round(decalage), t, urlPublique(req));
      // Un compte en attente de consentement n'a pas de coureur, donc rien à programmer.
      return "joueur" in r ? programmeAJour(id, t, Promise.resolve(r)) : r;
    }
    if (route === "POST /consentement/renvoyer") return renvoyerConsentement(jeu, envoyer, id, t, urlPublique(req));
    if (route === "GET /etat") return programmeAJour(id, t, vue(jeu, id, t));
    if (route === "GET /profil") return profil(jeu, id, t);
    if (route === "POST /maillot") return choisirMaillot(jeu, id, await corps(req), t);
    if (route === "POST /direction") return choisirDirection(jeu, id, await corps(req), t);
    if (route === "GET /amis") return vueAmis(jeu, id, urlPublique(req));
    if (route === "GET /amis/invitation") return invitation(jeu, id, url.searchParams.get("code"));
    if (route === "POST /amis") return ajouterAmi(jeu, id, await corps(req), urlPublique(req), t);
    if (route === "POST /amis/retirer") return retirerAmi(jeu, id, await corps(req), urlPublique(req));
    if (route === "GET /ligue") return vueLigue(jeu, id, t);
    if (route === "GET /classements") return vueClassement(jeu, id, url.searchParams, t);
    if (route === "GET /palmares") return palmares(jeu, id, t);
    if (route === "GET /peloton") return peloton(jeu, id, url.searchParams.get("zone"), t);
    if (route === "GET /connus") return connus(jeu, id, t);
    if (route === "GET /meteo") return calqueMeteo(jeu, url.searchParams.get("zone"), url.searchParams.get("h"), t);
    if (route === "GET /villes") return villesProches(jeu, id, t, url.searchParams.get("mode") === "file" ? "file" : "remplacer");
    if (route === "POST /etapes/apercu") return apercu(jeu, id, await corps(req), t);
    if (route === "POST /actions") return programmeAJour(id, t, agir(jeu, id, await corps(req), t));
    if (route === "GET /stats") return stats(jeu, id, t);
    if (route === "GET /garage") return vueGarage(jeu, id, t);
    if (route === "GET /cosmetiques") return vueCosmetiques(jeu, id, t);
    if (route === "POST /cosmetiques/porter") return porterCosmetique(jeu, id, await corps(req), t);
    if (route === "GET /boutique") return boutique(jeu, revenueCat, id, t);
    if (route === "POST /achats") return synchroniserAchats(jeu, revenueCat, id, t);
    if (route === "GET /notifications") return vueNotifications(jeu, id, t);
    if (route === "POST /notifications/reglages") return reglerNotifications(jeu, id, await corps(req), t);
    if (route === "POST /appareils") return enregistrerAppareil(jeu, id, await corps(req));
    if (route === "GET /compte") return vueCompte(jeu, id);
    if (route === "POST /compte/unites") return reglerUnites(jeu, id, await corps(req));
    if (route === "POST /compte/email") return demanderRattachement(jeu, envoyer, id, await corps(req), t);
    if (route === "POST /compte/email/valider") return validerRattachement(jeu, id, await corps(req), t);
    if (route === "POST /connexion/code") return demanderConnexion(jeu, envoyer, await corps(req), t);
    if (route === "POST /compte/suppression") return demanderSuppression(jeu, id, req.headers.authorization!.slice("Bearer ".length), t);
    if (route === "POST /compte/suppression/annuler") return annulerSuppression(jeu, id);
    if (route === "POST /test/purger" && o.horlogeDeTest) return { effaces: await purgerComptes(jeu, t, id) };
    // Tests de bout en bout : distribue à l'heure forcée, pour ce seul joueur.
    if (route === "POST /test/distribuer" && o.horlogeDeTest) return { envoyees: await distribuer(jeu, t, pousser, id) };
    const v = /^POST \/etapes\/([0-9a-f-]{36})\/valider$/.exec(route);
    if (v) return programmeAJour(id, t, valider(jeu, id, v[1], t));
    const gpx = /^GET \/etapes\/([0-9a-f-]{36})\/gpx$/.exec(route);
    if (gpx) return exporterGpx(jeu, id, gpx[1], t);
    const pa = /^GET \/etapes\/([0-9a-f-]{36})\/partage$/.exec(route);
    if (pa) return partage(jeu, id, pa[1], t);
    const r = /^POST \/etapes\/([0-9a-f-]{36})\/retirer$/.exec(route);
    if (r) return programmeAJour(id, t, retirer(jeu, id, r[1], t));
    throw new ErreurJeu(404, "route", `Route inconnue : ${route}`);
  }

  const serveur = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-headers", "authorization, content-type, x-kilomania-maintenant");
    if (req.method === "OPTIONS") return void res.writeHead(204).end();
    const debut = Date.now();
    try {
      const resultat = await router(req);
      if (resultat instanceof Fichier)
        res
          .writeHead(200, { "content-type": `${resultat.type}; charset=utf-8`, "content-disposition": `attachment; filename="${resultat.nom}"` })
          .end(resultat.contenu);
      else if (resultat instanceof Html)
        res
          .writeHead(resultat.statut, { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" })
          .end(resultat.html);
      else res.writeHead(200, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(resultat));
    } catch (e) {
      const erreur =
        e instanceof ErreurJeu ? e : new ErreurJeu(500, "interne", "Erreur interne du serveur. Réessaie dans un instant.");
      if (!(e instanceof ErreurJeu)) console.error(e);
      res
        .writeHead(erreur.statut, { "content-type": "application/json; charset=utf-8" })
        .end(JSON.stringify({ code: erreur.code, message: erreur.message, ...erreur.details }));
    } finally {
      if (process.env.KILOMANIA_JOURNAL) console.log(`${req.method} ${req.url} ${res.statusCode} ${Date.now() - debut} ms`);
    }
  });

  // Distribution des notifications chaque minute, à l'heure réelle. Avec l'horloge de test, les tests
  // la déclenchent eux-mêmes (POST /test/distribuer) : à l'heure réelle, elle ferait avancer leurs coureurs.
  if (!o.horlogeDeTest) {
    let enCours = false;
    const minuterie = setInterval(async () => {
      if (enCours) return;
      enCours = true;
      try {
        await distribuer(jeu, Math.floor(Date.now() / 60_000), pousser);
      } catch (e) {
        console.error("Distribution des notifications :", e);
      }
      try {
        // Comptes dont le délai de suppression est passé (et qui n'ont pas annulé).
        await purgerComptes(jeu, Math.floor(Date.now() / 60_000));
      } catch (e) {
        console.error("Effacement des comptes :", e);
      }
      try {
        await rafraichirClassements(jeu, Math.floor(Date.now() / 60_000), jeu.p.classements.parMinute);
      } catch (e) {
        console.error("Classements :", e);
      } finally {
        enCours = false;
      }
    }, 60_000);
    serveur.on("close", () => clearInterval(minuterie));
  }
  return serveur;
}

if (import.meta.main) {
  try {
    process.loadEnvFile(`${RACINE}.env.local`);
  } catch {
    // variables déjà présentes dans l'environnement
  }
  const env = (nom: string) => {
    const v = process.env[nom];
    if (!v) {
      console.error(`✗ Variable manquante : ${nom} (voir .env.local et le README).`);
      process.exit(2);
    }
    return v;
  };
  const serveur = creerServeur({
    supabaseUrl: env("SUPABASE_URL"),
    cleSecrete: env("SUPABASE_SECRET_KEY"),
    clePublique: env("SUPABASE_PUBLISHABLE_KEY"),
    urlRouteur: process.env.GRAPHHOPPER_URL ?? "http://localhost:8989",
    horlogeDeTest: process.env.KILOMANIA_HORLOGE_TEST === "1",
    email: { cle: process.env.RESEND_API_KEY, expediteur: process.env.KILOMANIA_EMAIL_EXPEDITEUR },
    urlPublique: process.env.KILOMANIA_URL_PUBLIQUE,
    revenueCat: { cle: process.env.REVENUECAT_SECRET_KEY },
  });
  const port = Number(process.env.PORT ?? 8787);
  serveur.listen(port, "0.0.0.0", () => {
    const adresse = serveur.address();
    const reel = typeof adresse === "object" && adresse ? adresse.port : port;
    console.log(`Serveur Kilomania prêt sur le port ${reel}`);
  });
}
