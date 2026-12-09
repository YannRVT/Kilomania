// Corse par ferry (phase 19) : une étape qui change de rive part d'un port relié, traverse sans
// kilomètres (traversée instantanée) et roule depuis le port d'arrivée le plus proche de la destination.
// La traversée est un segment de longueur nulle en tête d'itinéraire : le moteur le franchit aussitôt.
import type { Segment } from "../moteur/types.ts";
import { coordVille, ErreurJeu, verifier, type Jeu } from "./jeu.ts";
import { regionDe } from "./regions.ts";
import { cap, distanceM, lambert93, type Point } from "./routage.ts";

const CORSE = "94";

export interface Port {
  code: string;
  nom: string;
  lon: number;
  lat: number;
}

export interface Traversee {
  depart: Port;
  arrivee: Port;
}

const estEnCorse = (q: Point) => regionDe([q.lon, q.lat]) === CORSE;

/** Ports reliés à `code` (liaisons de config/parametres.json, dans les deux sens). */
function relies(j: Jeu, code: string): string[] {
  const liaisons = j.p.ferry.liaisons as { port: string; vers: string[] }[];
  return [...new Set(liaisons.flatMap((l) => (l.port === code ? l.vers : l.vers.includes(code) ? [l.port] : [])))];
}

const tousLesPorts = (j: Jeu) => [...new Set((j.p.ferry.liaisons as { port: string; vers: string[] }[]).flatMap((l) => [l.port, ...l.vers]))];

async function port(j: Jeu, code: string): Promise<Port> {
  const v = verifier(await j.db.from("villes").select("nom").eq("code", code).single(), "Port") as { nom: string };
  return { code, nom: v.nom, ...(await coordVille(j, code)) };
}

/** Port relié où se trouve le coureur (à moins de `rayonPortM`), du côté de `ici` ; null s'il n'est pas dans un port. */
export async function portIci(j: Jeu, ici: Point): Promise<Port | null> {
  const corse = estEnCorse(ici);
  for (const code of tousLesPorts(j)) {
    const p = await port(j, code);
    if (estEnCorse(p) === corse && distanceM([ici.lon, ici.lat], [p.lon, p.lat]) <= j.p.ferry.rayonPortM) return p;
  }
  return null;
}

/**
 * Traversée nécessaire pour aller de `depart` à `arrivee` : null si les deux sont du même côté.
 * Refus lisible si le coureur n'est pas dans un port relié.
 */
export async function traversee(j: Jeu, depart: Point, arrivee: Point): Promise<Traversee | null> {
  if (estEnCorse(depart) === estEnCorse(arrivee)) return null;
  const ici = await portIci(j, depart);
  if (!ici) {
    const ports = await Promise.all(tousLesPorts(j).map((c) => port(j, c)));
    const noms = ports.filter((p) => estEnCorse(p) === estEnCorse(depart)).map((p) => p.nom);
    throw new ErreurJeu(422, "ferry_port", `Pour traverser, rejoins d'abord un port relié : ${noms.join(", ")}.`);
  }
  const candidats = await Promise.all(relies(j, ici.code).map((c) => port(j, c)));
  const proche = candidats.reduce((a, b) =>
    distanceM([b.lon, b.lat], [arrivee.lon, arrivee.lat]) < distanceM([a.lon, a.lat], [arrivee.lon, arrivee.lat]) ? b : a,
  );
  return { depart: ici, arrivee: proche };
}

/** Destinations par ferry depuis le port où se trouve le coureur (choix d'étape). */
export async function destinationsFerry(j: Jeu, ici: Point): Promise<{ code: string; nom: string; lon: number; lat: number; depuis: string }[]> {
  const p = await portIci(j, ici);
  if (!p) return [];
  return Promise.all(relies(j, p.code).map(async (c) => ({ ...(await port(j, c)), depuis: p.nom })));
}

/** Segment de traversée : longueur nulle (aucun km), du port de départ au port d'arrivée. */
export function segmentFerry(t: Traversee, altitude: number): Segment {
  const { x, y } = lambert93([t.depart.lon, t.depart.lat]);
  return {
    longueurM: 0,
    pente: 0,
    altitude,
    x,
    y,
    cap: cap([t.depart.lon, t.depart.lat], [t.arrivee.lon, t.arrivee.lat]),
    ferry: { depart: t.depart.nom, arrivee: t.arrivee.nom },
  };
}
