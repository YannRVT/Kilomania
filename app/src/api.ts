// Accès au serveur de jeu. L'app ne calcule rien : elle affiche ce que le serveur renvoie.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import Constants from "expo-constants";
import "react-native-url-polyfill/auto";
import type { ColFermeApercu, Gain, PrevisionHeure, VueAlerte, VueEtat, VueMeteo, VueProfil } from "../../serveur/jeu.ts";
import type { ColEtape, Point, PointTrace } from "../../serveur/routage.ts";
import type { TypeNotif, vueNotifications } from "../../serveur/notifications.ts";
import type { Cycliste, CyclisteAnonyme, CyclisteConnu, OptionsInscription, ResultatInscription, VueDefis, VueMisesEnAvant, VuePalmares, VueConnus, VuePeloton } from "../../serveur/jeu.ts";

import type { Invitation, VueAmis } from "../../serveur/amis.ts";
export type { Invitation, VueAmis };
import type { VueAchats, VueBoutique, VuePack } from "../../serveur/achats.ts";
import type { VueGarage, VueObjet } from "../../serveur/garage.ts";
import type { VueCosmetique, VueCosmetiques } from "../../serveur/cosmetiques.ts";
import type { Apparence } from "../../serveur/jeu.ts";
import type { VueCompte } from "../../serveur/compte.ts";
export type { VueCompte };
import type { EtapeDetaillee, JourStats, VuePartage, VueStats } from "../../serveur/stats.ts";
export type { EtapeDetaillee, JourStats, VuePartage, VueStats };
export type { Apparence };
export type { VueCosmetique, VueCosmetiques };
export type { VueGarage, VueObjet };
import type { Emplacement } from "../../moteur/parametres.ts";
export type { VueAchats, VueBoutique, VuePack };
import type { VueLigue } from "../../serveur/ligues.ts";
export type { VueLigue };
import type { VueClassement } from "../../serveur/classements.ts";
export type { VueClassement };
import type { VueCalqueMeteo } from "../../serveur/calque-meteo.ts";
export type { VueCalqueMeteo };
export type { Cycliste, CyclisteAnonyme, CyclisteConnu, OptionsInscription, ResultatInscription, VueDefis, VueMisesEnAvant, VuePalmares, VuePeloton };

export type { TypeNotif };
export type VueNotifications = Awaited<ReturnType<typeof vueNotifications>>;

export type { ColEtape, ColFermeApercu, Gain, Point, PointTrace, PrevisionHeure, VueAlerte, VueEtat, VueMeteo, VueProfil };

export interface Ville {
  code: string;
  nom: string;
  population: number;
  lon: number;
  lat: number;
  distanceKm: number;
}

export type ModeEtape = "remplacer" | "file";

export interface Variante {
  id: string;
  variante: string;
  distanceM: number;
  dplusM: number;
  points: PointTrace[];
  cols: ColEtape[];
  dureeEstimeeMin: number | null;
  arriveePrevue: string | null;
  prevision: PrevisionHeure[];
  colsFermes: ColFermeApercu[];
  /** Tempête ou canicule sur l'étape (phase 17). */
  alertes: VueAlerte[];
  /** Traversée en ferry en tête d'étape (instantanée, sans km) ; null sinon. */
  ferry: { depart: string; arrivee: string } | null;
}

export interface Apercu {
  mode: ModeEtape;
  variantes: Variante[];
  id: string;
  depart: Point;
  arrivee: { code: string | null; nom: string; lon: number; lat: number };
  distanceM: number;
  dplusM: number;
  points: PointTrace[];
  cols: ColEtape[];
  dureeEstimeeMin: number | null;
  arriveePrevue: string | null;
  prevision: PrevisionHeure[];
  colsFermes: ColFermeApercu[];
  /** Tempête ou canicule sur l'étape (phase 17). */
  alertes: VueAlerte[];
  /** Traversée en ferry en tête d'étape (instantanée, sans km) ; null sinon. */
  ferry: { depart: string; arrivee: string } | null;
}

export type Aliment = "gel" | "barre";

/** Port de l'autre rive, depuis le port où se trouve le coureur (phase 19). */
export interface DestinationFerry {
  code: string;
  nom: string;
  lon: number;
  lat: number;
  depuis: string;
}

export class ErreurServeur extends Error {
  constructor(
    readonly statut: number,
    readonly code: string,
    message: string,
    readonly attenteMin?: number,
    readonly manque?: number,
    /** Adresse masquée du parent (compte en attente de consentement). */
    readonly emailParent?: string,
    /** Suppression demandée : date d'effacement définitif (ISO). */
    readonly effacementLe?: string,
  ) {
    super(message);
  }
}

/** Serveur de jeu : variable EXPO_PUBLIC_SERVEUR_URL, sinon le Mac qui sert Metro, port 8787. */
function urlServeur(): string {
  const env = process.env.EXPO_PUBLIC_SERVEUR_URL;
  if (env) return env.replace(/\/$/, "");
  const hote = Constants.expoConfig?.hostUri?.split(":")[0] ?? "localhost";
  return `http://${hote}:8787`;
}

const SERVEUR = urlServeur();
let supabase: SupabaseClient | null = null;

async function client(): Promise<SupabaseClient> {
  if (supabase) return supabase;
  const r = await fetch(`${SERVEUR}/config`);
  const c = (await r.json()) as { supabaseUrl: string; clePublique: string };
  supabase = createClient(c.supabaseUrl, c.clePublique, {
    auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return supabase;
}

/** Compte minimal : session anonyme Supabase, conservée sur le téléphone. */
async function jeton(): Promise<string> {
  const s = await client();
  const { data } = await s.auth.getSession();
  if (data.session) return data.session.access_token;
  const { data: d, error } = await s.auth.signInAnonymously();
  if (error || !d.session) throw new ErreurServeur(0, "auth", "Connexion impossible. Vérifie le réseau et réessaie.");
  return d.session.access_token;
}

/** Identifiant du joueur (compte Supabase) : c'est aussi l'identifiant RevenueCat des achats. */
export async function identifiantJoueur(): Promise<string> {
  await jeton();
  const { data } = await (await client()).auth.getSession();
  if (!data.session) throw new ErreurServeur(0, "auth", "Connexion impossible. Vérifie le réseau et réessaie.");
  return data.session.user.id;
}

/** Texte brut d'une route qui renvoie un fichier (export GPX). */
async function fichier(chemin: string): Promise<string> {
  let r: Response;
  try {
    r = await fetch(`${SERVEUR}${chemin}`, { headers: { authorization: `Bearer ${await jeton()}` } });
  } catch (e) {
    if (e instanceof ErreurServeur) throw e;
    throw new ErreurServeur(0, "reseau", "Pas de réseau : il faut être connecté pour exporter une étape.");
  }
  if (!r.ok) {
    const json = (await r.json().catch(() => ({}))) as { code?: string; message?: string };
    throw new ErreurServeur(r.status, json.code ?? "inconnue", json.message ?? `Erreur ${r.status}`);
  }
  return r.text();
}

/**
 * Nouveau téléphone : vérifie le code reçu par e-mail auprès de Supabase Auth. La session du compte
 * remplace la session anonyme de ce téléphone (abandonnée : elle n'avait pas encore de coureur).
 */
async function seConnecter(email: string, code: string): Promise<void> {
  const s = await client();
  const { error } = await s.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email" });
  if (error) throw new ErreurServeur(400, "code_faux", "Ce code n'est pas le bon, ou il a expiré : demandes-en un nouveau.");
}

async function appel<T>(methode: "GET" | "POST", chemin: string, corps?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${SERVEUR}${chemin}`, {
      method: methode,
      headers: { authorization: `Bearer ${await jeton()}`, "content-type": "application/json" },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    });
  } catch (e) {
    if (e instanceof ErreurServeur) throw e;
    // Sans réseau, rien ne se décide : le serveur seul fait avancer le jeu.
    throw new ErreurServeur(0, "reseau", "Pas de réseau : il faut être connecté pour cette action. Ton coureur continue d'avancer.");
  }
  const json = (await r.json().catch(() => ({}))) as { code?: string; message?: string; attenteMin?: number; manque?: number; emailParent?: string; effacementLe?: string };
  if (!r.ok)
    throw new ErreurServeur(r.status, json.code ?? "inconnue", json.message ?? `Erreur ${r.status}`, json.attenteMin, json.manque, json.emailParent, json.effacementLe);
  return json as T;
}

export const api = {
  etat: () => appel<VueEtat>("GET", "/etat"),
  /** Zone visible : ouest, sud, est, nord (degrés). */
  palmares: () => appel<VuePalmares>("GET", "/palmares"),
  amis: () => appel<VueAmis>("GET", "/amis"),
  ligue: () => appel<VueLigue>("GET", "/ligue"),
  boutique: () => appel<VueBoutique>("GET", "/boutique"),
  garage: () => appel<VueGarage>("GET", "/garage"),
  stats: () => appel<VueStats>("GET", "/stats"),
  compte: () => appel<VueCompte>("GET", "/compte"),
  reglerUnites: (unites: "km" | "mi") => appel<VueCompte>("POST", "/compte/unites", { unites }),
  rattacherEmail: (email: string) => appel<VueCompte>("POST", "/compte/email", { email }),
  validerEmail: (code: string) => appel<VueCompte>("POST", "/compte/email/valider", { code }),
  codeConnexion: (email: string) => appel<{ envoye: true }>("POST", "/connexion/code", { email }),
  seConnecter,
  demanderSuppression: () => appel<VueCompte>("POST", "/compte/suppression"),
  annulerSuppression: () => appel<VueCompte>("POST", "/compte/suppression/annuler"),
  acheterStats: () => appel<VueEtat>("POST", "/actions", { type: "acheterStats" }),
  acheterRavitoAuto: (duree: "24h" | "30j") => appel<VueEtat>("POST", "/actions", { type: "acheterRavitoAuto", duree }),
  gpx: (etapeId: string) => fichier(`/etapes/${etapeId}/gpx`),
  partage: (etapeId: string) => appel<VuePartage>("GET", `/etapes/${etapeId}/partage`),
  cosmetiques: () => appel<VueCosmetiques>("GET", "/cosmetiques"),
  acheterCosmetique: (id: string) => appel<VueEtat>("POST", "/actions", { type: "acheterCosmetique", id }),
  porterCosmetique: (id: string) => appel<VueCosmetiques>("POST", "/cosmetiques/porter", { id }),
  acheterEquipement: (emplacement: Emplacement) => appel<VueEtat>("POST", "/actions", { type: "acheterEquipement", emplacement }),
  synchroniserAchats: () => appel<VueAchats>("POST", "/achats"),
  classement: (portee: VueClassement["portee"], mesure: VueClassement["mesure"], precedente: boolean) =>
    appel<VueClassement>("GET", `/classements?portee=${portee}&mesure=${mesure}&semaine=${precedente ? "precedente" : "courante"}`),
  invitation: (code: string) => appel<Invitation>("GET", `/amis/invitation?code=${encodeURIComponent(code)}`),
  ajouterAmi: (code: string) => appel<VueAmis>("POST", "/amis", { code }),
  retirerAmi: (code: string) => appel<VueAmis>("POST", "/amis/retirer", { code }),
  connus: () => appel<VueConnus>("GET", "/connus"),
  meteo: (zone: [number, number, number, number], h: number) => appel<VueCalqueMeteo>("GET", `/meteo?zone=${zone.join(",")}&h=${h}`),
  peloton: (zone: [number, number, number, number]) => appel<VuePeloton>("GET", `/peloton?zone=${zone.map((x) => x.toFixed(4)).join(",")}`),
  profil: () => appel<VueProfil>("GET", "/profil"),
  choisirMaillot: (maillot: string) => appel<VueProfil>("POST", "/maillot", { maillot }),
  optionsInscription: () => appel<OptionsInscription>("GET", "/inscription"),
  creerJoueur: (inscription: { pseudo: string; cycliste: Cycliste; trancheAge: string; pays?: string; emailParent?: string }) =>
    appel<ResultatInscription>("POST", "/joueur", { ...inscription, decalageHoraireMin: -new Date().getTimezoneOffset() }),
  renvoyerConsentement: () => appel<{ emailParent: string }>("POST", "/consentement/renvoyer"),
  villes: (mode: ModeEtape = "remplacer") =>
    appel<{ depart: Point; villes: Ville[]; misesEnAvant: VueMisesEnAvant; ferry: DestinationFerry[] }>("GET", `/villes?mode=${mode}`),
  choisirDirection: (direction: string) => appel<{ direction: string }>("POST", "/direction", { direction }),
  apercu: (destination: { ville: string } | { lon: number; lat: number } | { objectif: string }, mode: ModeEtape = "remplacer") =>
    appel<Apercu>("POST", "/etapes/apercu", { ...destination, mode }),
  retirer: (id: string) => appel<VueEtat>("POST", `/etapes/${id}/retirer`),
  valider: (id: string) => appel<VueEtat>("POST", `/etapes/${id}/valider`),
  manger: (aliment: Aliment) => appel<VueEtat>("POST", "/actions", { type: "manger", aliment }),
  acheter: (aliment: Aliment, quantite = 1) => appel<VueEtat>("POST", "/actions", { type: "acheterRavito", aliment, quantite }),
  reglerCoucher: (minutes: number) => appel<VueEtat>("POST", "/actions", { type: "reglerCoucher", minutes }),
  reglerFuseau: () => appel<VueEtat>("POST", "/actions", { type: "reglerFuseau", decalageMin: -new Date().getTimezoneOffset() }),
  reveiller: () => appel<VueEtat>("POST", "/actions", { type: "reveiller" }),
  pause: () => appel<VueEtat>("POST", "/actions", { type: "pause" }),
  reprendre: () => appel<VueEtat>("POST", "/actions", { type: "reprendre" }),
  notifications: () => appel<VueNotifications>("GET", "/notifications"),
  reglerNotifications: (types: Partial<Record<TypeNotif, boolean>>) =>
    appel<VueNotifications>("POST", "/notifications/reglages", { types }),
  enregistrerAppareil: (jeton: string) => appel<{ ok: true }>("POST", "/appareils", { jeton }),
};
