// Notifications push : le serveur prévoit les événements des prochaines heures avec le moteur,
// applique les règles (priorités, plafond de fierté, résumé, nuit, anti-spam) et programme les envois.
// Un distributeur envoie ensuite les envois arrivés à échéance par le service push d'Expo.
import { alertesMeteo, avancer, fenetreNuit, minuteLocale, type Contexte } from "../moteur/moteur.ts";
import type { Parametres } from "../moteur/parametres.ts";
import type { EtatCoureur, Minute } from "../moteur/types.ts";
import { charger, ctx, ErreurJeu, iso, libelles, texteAlerte, verifier, type Charge, type Jeu } from "./jeu.ts";

/** Types désactivables par le joueur. */
export const TYPES = ["energie", "fringale", "stock", "arrivee", "colFerme", "meteo", "col", "ville", "reprise"] as const;
export type TypeNotif = (typeof TYPES)[number];
export type Niveau = "agir" | "fierte" | "info";

/** Un événement prévu (ou passé) qui mérite d'être signalé. */
export interface Fait {
  t: Minute;
  type: TypeNotif;
  niveau: Niveau;
  nom?: string;
  /** Météo : « Tempête prévue sur ta route vers 15 h 20 ». */
  texte?: string;
}

/** Un envoi programmé : une notification seule, ou un résumé de plusieurs faits. */
export interface Envoi {
  t: Minute;
  type: TypeNotif | "resume";
  niveau: Niveau;
  titre: string;
  texte: string;
  faits: Fait[];
}

/** Envoi déjà parti (ou dû) : compte pour l'anti-spam et le plafond de fierté. */
export type EnvoiPasse = Pick<Envoi, "t" | "type" | "niveau">;

// ---------------------------------------------------------------------------
// Prévision

export interface Noms {
  /** Nom des cols, par identifiant. */
  cols: Map<string, string>;
  /** Nom de la ville d'arrivée, par identifiant d'itinéraire (= identifiant d'étape). */
  arrivees: Map<string, string>;
}

/** Faits des `dureeMin` prochaines minutes si le joueur ne fait rien (le moteur est déterministe). */
export function prevoir(etat: EtatCoureur, dureeMin: number, c: Contexte, noms: Noms): Fait[] {
  const seuil = c.p.notifications.energieBassePct;
  const faits: Fait[] = [];
  let energie = etat.energie;
  const r = avancer(etat, etat.t + dureeMin, {
    ...c,
    observateur: (i) => {
      if (energie >= seuil && i.energie < seuil) faits.push({ t: i.t, type: "energie", niveau: "agir" });
      energie = i.energie;
    },
  });
  // Arrivée sans étape suivante : la dernière étape de la file (elle ne change pas sans action du joueur).
  const derniere = (etat.file.at(-1) ?? etat.itineraire)?.id;
  // Tempête ou canicule sur la route : prévenir assez tôt pour mettre en pause ou changer d'itinéraire.
  for (const a of alertesMeteo(etat, dureeMin, c)) {
    const nom = a.type === "tempete" ? "Tempête" : "Canicule";
    faits.push({ t: Math.max(etat.t, a.t - c.p.evenements.prevenirAvantMin), type: "meteo", niveau: "agir", nom, texte: texteAlerte(a.type, a.t, etat.decalageHoraireMin) });
  }
  // Fringale sous ravito automatique, musette vide : « stock vide » remplace la fringale (même minute).
  const stockVide = new Set(r.evenements.flatMap((ev) => (ev.type === "stockVide" ? [ev.t] : [])));
  for (const ev of r.evenements) {
    // La nuit masque le statut : se coucher ou se lever en fringale n'est ni une reprise ni une nouvelle fringale.
    if (ev.type === "statut" && ev.vers === "fringale" && ev.de !== "nuit")
      faits.push({ t: ev.t, type: stockVide.has(ev.t) ? "stock" : "fringale", niveau: "agir" });
    else if (ev.type === "statut" && ev.de === "fringale" && ev.vers !== "nuit") faits.push({ t: ev.t, type: "reprise", niveau: "info" });
    else if (ev.type === "arrivee" && ev.itineraire === derniere)
      faits.push({ t: ev.t, type: "arrivee", niveau: "agir", nom: noms.arrivees.get(ev.itineraire) });
    else if (ev.type === "colFerme") faits.push({ t: ev.t, type: "colFerme", niveau: "agir", nom: noms.cols.get(ev.id) });
    else if (ev.type === "col") {
      const fierte = (c.p.notifications.categoriesFierte as string[]).includes(ev.categorie);
      faits.push({ t: ev.t, type: "col", niveau: fierte ? "fierte" : "info", nom: noms.cols.get(ev.id) });
    } else if (ev.type === "ville" && ev.nouvelle) faits.push({ t: ev.t, type: "ville", niveau: "info" });
  }
  return faits.sort((a, b) => a.t - b.t);
}

// ---------------------------------------------------------------------------
// Programme : règles d'envoi

export interface Regles {
  p: Parametres;
  /** Types désactivés par le joueur. */
  off: ReadonlySet<string>;
  /** Fin de la nuit du joueur si t tombe dedans, sinon null. */
  reveil: (t: Minute) => Minute | null;
  /** Jour local du joueur (plafond de fierté). */
  jour: (t: Minute) => number;
  /** Heure locale « 14 h 05 » pour le texte des résumés. */
  heure: (t: Minute) => string;
}

/**
 * Programme les envois à partir des faits, dans l'ordre du temps :
 * - « agir » : envoyé tout de suite, hors plafond ;
 * - « fierté » : envoyé tout de suite, au plus `fierteParJour` par jour local ;
 * - « info » : regroupé dans un résumé envoyé `resumeApresMin` après le premier fait ;
 * - pendant la nuit du joueur, rien n'est envoyé : tout passe dans un résumé au réveil ;
 * - jamais deux envois du même type à moins de `antiSpamMin` (le second est abandonné ; un résumé est retardé).
 */
export function programmer(faits: Fait[], passes: EnvoiPasse[], r: Regles): Envoi[] {
  const { antiSpamMin, fierteParJour, resumeApresMin } = r.p.notifications;
  const envois: Envoi[] = [];
  const tous = () => [...passes, ...envois];
  const dernier = (type: string) => Math.max(-Infinity, ...tous().filter((e) => e.type === type).map((e) => e.t));
  const fiertesDuJour = (t: Minute) => tous().filter((e) => e.niveau === "fierte" && r.jour(e.t) === r.jour(t)).length;
  const horsNuit = (t: Minute) => r.reveil(t) ?? t;

  let resume = null as { t: Minute; faits: Fait[] } | null;
  const fermerResume = () => {
    if (resume) envois.push(composerResume(resume.t, resume.faits, r));
    resume = null;
  };
  const versResume = (f: Fait, voulu: Minute) => {
    if (resume && f.t > resume.t) fermerResume();
    if (!resume) resume = { t: horsNuit(Math.max(voulu, dernier("resume") + antiSpamMin)), faits: [] };
    resume.faits.push(f);
  };

  for (const f of [...faits].sort((a, b) => a.t - b.t)) {
    if (r.off.has(f.type)) continue;
    if (resume && f.t > resume.t) fermerResume();
    const reveil = r.reveil(f.t);
    if (reveil !== null) versResume(f, reveil);
    else if (f.niveau === "info") versResume(f, f.t + resumeApresMin);
    else if (f.t - dernier(f.type) < antiSpamMin) continue;
    else if (f.niveau === "fierte" && fiertesDuJour(f.t) >= fierteParJour) continue;
    else envois.push(notification(f, r.p));
  }
  fermerResume();
  return envois;
}

function notification(f: Fait, p: Parametres): Envoi {
  const de = (nom: string | undefined, sinon: string) => nom ?? sinon;
  const textes: Record<TypeNotif, [string, string]> = {
    energie: ["Énergie basse", `Ton coureur est passé sous ${p.notifications.energieBassePct} % d'énergie. Un gel ou une barre ?`],
    fringale: ["Fringale !", "Ton coureur n'a plus d'énergie et avance au ralenti. Nourris-le vite."],
    stock: ["Musette vide", "Le ravito automatique n'a plus rien à donner : ton coureur est en fringale. Rachète des gels."],
    arrivee: [`Arrivé à ${de(f.nom, "destination")}`, "Ton coureur attend sa prochaine étape."],
    colFerme: ["Col fermé", `${de(f.nom, "Le col")} est fermé par la neige : ton coureur attend au pied.`],
    meteo: [`${de(f.nom, "Météo dangereuse")} sur ta route`, `${de(f.texte, "Météo dangereuse prévue sur ta route")}. Pause ou autre itinéraire ?`],
    col: [`${de(f.nom, "Col")} franchi !`, "Un grand col de plus à ton palmarès."],
    ville: ["Nouvelle ville", "Ton coureur découvre une nouvelle ville."],
    reprise: ["Ça repart", "Ton coureur est sorti de la fringale."],
  };
  const [titre, texte] = textes[f.type];
  return { t: f.t, type: f.type, niveau: f.niveau, titre, texte, faits: [f] };
}

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;
const enumerer = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} et ${l.at(-1)}`);

/** « 3 cols et 2 villes depuis 14 h 05 », précédé des faits importants survenus pendant la nuit. */
export function composerResume(t: Minute, faits: Fait[], r: Regles): Envoi {
  const n = (type: TypeNotif) => faits.filter((f) => f.type === type).length;
  const importants = faits
    .filter((f) => f.type !== "col" && f.type !== "ville")
    .map((f) => notification(f, r.p).titre.replace(/ !$/, ""));
  const compte = enumerer([
    ...(n("col") ? [pluriel(n("col"), "col")] : []),
    ...(n("ville") ? [pluriel(n("ville"), "ville")] : []),
  ]);
  const depuis = `depuis ${r.heure(faits[0].t)}`;
  const texte = [...new Set(importants), ...(compte ? [`${compte} ${depuis}`] : [])].join(" · ");
  const nuit = faits.some((f) => r.reveil(f.t) !== null);
  return {
    t,
    type: "resume",
    niveau: "info",
    titre: nuit ? "Pendant ta nuit" : "Ton coureur avance",
    texte: compte ? texte : `${texte} (${depuis})`,
    faits,
  };
}

export function regles(p: Parametres, etat: EtatCoureur, off: Iterable<string>): Regles {
  const decalage = etat.decalageHoraireMin;
  return {
    p,
    off: new Set(off),
    reveil: (t) => {
      const debut = fenetreNuit(etat, t, p);
      return debut === null ? null : debut + p.nuit.dureeH * 60;
    },
    jour: (t) => Math.floor((t + decalage) / 1440),
    heure: (t) => {
      const m = minuteLocale(t, decalage);
      return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
    },
  };
}

// ---------------------------------------------------------------------------
// Base de données

interface LigneNotif {
  id: number;
  envoi_t: Minute;
  type: string;
  niveau: Niveau;
  titre: string;
  texte: string;
  faits: Fait[];
  envoyee_t: Minute | null;
}

async function typesCoupes(j: Jeu, joueurId: string): Promise<string[]> {
  const r = verifier(
    await j.db.from("joueurs").select("notifications_off").eq("id", joueurId).single(),
    "Réglages des notifications",
  ) as { notifications_off: string[] };
  return r.notifications_off;
}

/**
 * Recalcule les envois à venir du coureur à partir de son état à « maintenant ».
 * Les envois passés restent ; les faits passés d'un résumé pas encore envoyé sont repris.
 */
export async function reprogrammer(j: Jeu, joueurId: string, t: Minute, deja?: Charge): Promise<void> {
  const c = deja ?? (await charger(j, joueurId, t));
  const etat = c.coureur.etat;
  const { horizonH, margeReprogrammationMin, antiSpamMin } = j.p.notifications;
  const lignes = verifier(
    await j.db
      .from("notifications")
      .select("id, envoi_t, type, niveau, titre, texte, faits, envoyee_t")
      .eq("coureur_id", c.coureur.id)
      .gte("envoi_t", etat.t - 2 * 1440 - antiSpamMin),
    "Lecture des notifications",
  ) as LigneNotif[];
  const reste = (l: LigneNotif) => l.envoyee_t !== null || l.envoi_t <= etat.t;
  const passes = lignes.filter(reste).map((l) => ({ t: l.envoi_t, type: l.type as Envoi["type"], niveau: l.niveau }));
  const reportes = lignes.filter((l) => !reste(l)).flatMap((l) => l.faits.filter((f) => f.t <= etat.t));

  const noms: Noms = { cols: libelles(c), arrivees: new Map() };
  for (const e of [c.etape, ...c.file]) if (e) noms.arrivees.set(e.id, e.arrivee_nom);
  const faits = [...reportes, ...prevoir(etat, horizonH * 60, ctx(j), noms)];
  const envois = programmer(faits, passes, regles(j.p, etat, await typesCoupes(j, joueurId)));
  verifier(
    await j.db.rpc("reprogrammer_notifications", {
      coureur: c.coureur.id,
      apres: etat.t,
      envois,
      prochain: etat.t + horizonH * 60 - margeReprogrammationMin,
    }),
    "Programme des notifications",
  );
}

/** Ce que le joueur voit : ses réglages et ses notifications des dernières 48 h (envoyées et prévues). */
export async function vueNotifications(j: Jeu, joueurId: string, t: Minute) {
  const c = await charger(j, joueurId, t);
  const off = await typesCoupes(j, joueurId);
  const lignes = verifier(
    await j.db
      .from("notifications")
      .select("id, envoi_t, type, niveau, titre, texte, faits, envoyee_t")
      .eq("coureur_id", c.coureur.id)
      .gte("envoi_t", t - 2 * 1440)
      .order("envoi_t", { ascending: true }),
    "Lecture des notifications",
  ) as LigneNotif[];
  return {
    types: TYPES.map((type) => ({ type, actif: !off.includes(type) })),
    notifications: lignes.map((l) => ({
      envoi: iso(l.envoi_t),
      type: l.type,
      niveau: l.niveau,
      titre: l.titre,
      texte: l.texte,
      faits: l.faits.map((f) => ({ ...f, t: iso(f.t) })),
      envoyee: l.envoyee_t !== null,
    })),
  };
}

/** Active ou coupe des types de notification, puis recalcule le programme. */
export async function reglerNotifications(j: Jeu, joueurId: string, corps: unknown, t: Minute) {
  const b = (corps ?? {}) as { types?: unknown };
  const types = b.types as Record<string, unknown> | undefined;
  if (typeof types !== "object" || types === null || Array.isArray(types))
    throw new ErreurJeu(400, "types", "Indique les types à régler, par exemple { \"types\": { \"col\": false } }.");
  const off = new Set(await typesCoupes(j, joueurId));
  for (const [type, actif] of Object.entries(types)) {
    if (!(TYPES as readonly string[]).includes(type)) throw new ErreurJeu(400, "type_inconnu", `Type de notification inconnu : « ${type} ».`);
    if (typeof actif !== "boolean") throw new ErreurJeu(400, "types", `« ${type} » : true ou false.`);
    if (actif) off.delete(type);
    else off.add(type);
  }
  verifier(await j.db.from("joueurs").update({ notifications_off: [...off] }).eq("id", joueurId), "Réglages des notifications");
  await reprogrammer(j, joueurId, t);
  return vueNotifications(j, joueurId, t);
}

const FORMAT_JETON = /^Expo(nent)?PushToken\[[^\]\s]{1,200}\]$/;

/** Enregistre le jeton push Expo de l'appareil du joueur. */
export async function enregistrerAppareil(j: Jeu, joueurId: string, corps: unknown) {
  const jeton = (corps as { jeton?: unknown } | null)?.jeton;
  if (typeof jeton !== "string" || !FORMAT_JETON.test(jeton)) throw new ErreurJeu(400, "jeton", "Jeton push invalide.");
  verifier(
    await j.db.from("appareils").upsert({ jeton, joueur_id: joueurId, maj_le: new Date().toISOString() }),
    "Enregistrement de l'appareil",
  );
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Distribution

export interface MessagePush {
  to: string;
  title: string;
  body: string;
  sound: "default";
  data: { type: string; envoi: string };
}

/** Envoie des messages ; renvoie les jetons que le service déclare inconnus (appareil désinstallé). */
export type Pousser = (messages: MessagePush[]) => Promise<string[]>;

export function pousserExpo(url: string): Pousser {
  return async (messages) => {
    const inconnus: string[] = [];
    for (let i = 0; i < messages.length; i += 100) {
      const lot = messages.slice(i, i + 100);
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(lot),
      });
      if (!r.ok) throw new Error(`Push Expo : HTTP ${r.status}`);
      const tickets = ((await r.json()) as { data?: { status: string; details?: { error?: string } }[] }).data ?? [];
      tickets.forEach((tk, k) => {
        if (tk.details?.error === "DeviceNotRegistered") inconnus.push(lot[k].to);
      });
    }
    return inconnus;
  };
}

/**
 * Tâche périodique : recalcule les programmes arrivés à leur horizon, puis envoie les notifications dues.
 * `joueurId` restreint à un joueur (tests de bout en bout).
 */
export async function distribuer(j: Jeu, t: Minute, pousser: Pousser, joueurId?: string): Promise<number> {
  let q = j.db.from("coureurs").select("joueur_id").lte("replanifier_t", t);
  if (joueurId) q = q.eq("joueur_id", joueurId);
  for (const { joueur_id } of verifier(await q, "Programmes à recalculer") as { joueur_id: string }[]) {
    await reprogrammer(j, joueur_id, t).catch((e) => console.error("Notifications :", e));
  }

  let d = j.db
    .from("notifications")
    .select("id, envoi_t, type, titre, texte, coureurs!inner(joueur_id, etat)")
    .is("envoyee_t", null)
    .lte("envoi_t", t)
    .order("envoi_t", { ascending: true });
  if (joueurId) d = d.eq("coureurs.joueur_id", joueurId);
  const dues = verifier(await d, "Notifications dues") as unknown as {
    id: number;
    envoi_t: Minute;
    type: string;
    titre: string;
    texte: string;
    coureurs: { joueur_id: string; etat: EtatCoureur };
  }[];
  let envoyees = 0;
  for (const n of dues) {
    // Filet de sécurité : jamais d'envoi pendant la nuit du joueur (envoi en retard, coucher modifié).
    const reveil = regles(j.p, n.coureurs.etat, []).reveil(t);
    if (reveil !== null) {
      verifier(await j.db.from("notifications").update({ envoi_t: reveil }).eq("id", n.id), "Report au réveil");
      continue;
    }
    const appareils = verifier(
      await j.db.from("appareils").select("jeton").eq("joueur_id", n.coureurs.joueur_id),
      "Appareils du joueur",
    ) as { jeton: string }[];
    if (appareils.length) {
      const inconnus = await pousser(
        appareils.map((a) => ({
          to: a.jeton,
          title: n.titre,
          body: n.texte,
          sound: "default",
          data: { type: n.type, envoi: iso(n.envoi_t) },
        })),
      );
      if (inconnus.length) await j.db.from("appareils").delete().in("jeton", inconnus);
    }
    verifier(await j.db.from("notifications").update({ envoyee_t: t }).eq("id", n.id), "Notification envoyée");
    envoyees++;
  }
  return envoyees;
}
