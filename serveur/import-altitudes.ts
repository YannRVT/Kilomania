// Import de la BD ALTI® 25 m de l'IGN (licence ouverte Etalab 2.0) en dalles binaires lues par
// le serveur (voir serveur/altitudes.ts). Usage : npm run import-altitudes [D058 D075 …]
// Sans argument : les départements des régions couvertes par le routeur (routeur/lancer.sh).
// Idempotent : un département déjà importé est sauté. Il faut bsdtar (fourni avec macOS ;
// paquet libarchive-tools sous Linux) pour ouvrir les archives .7z de l'IGN.
// Disque : ≈ 40 Mo d'archive par département pendant l'import, ≈ 4 Mo par dalle de 25 km.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { lireDalle, MAILLES, PAS_M } from "./altitudes.ts";

const RACINE = fileURLToPath(new URL("..", import.meta.url));
const DOSSIER = process.env.BDALTI_DOSSIER ?? join(RACINE, "donnees/bdalti/dalles");
const FLUX = "https://data.geopf.fr/telechargement/resource/BDALTI";

/** Régions de routeur/lancer.sh : Île-de-France, Picardie, Haute-Normandie, Centre, Champagne-Ardenne, Bourgogne, Corse. */
const DEPARTEMENTS_ROUTEUR = [
  "075", "077", "078", "091", "092", "093", "094", "095",
  "002", "060", "080",
  "027", "076",
  "018", "028", "036", "037", "041", "045",
  "008", "010", "051", "052",
  "021", "058", "071", "089",
  "02A", "02B",
].map((d) => `D${d}`);

/** Nom de la livraison 25 m ASC Lambert-93 la plus récente du département. */
async function livraison(dep: string): Promise<string> {
  const r = await fetch(`${FLUX}?zone=${dep}`);
  if (!r.ok) throw new Error(`Flux IGN ${dep} : ${r.status}`);
  // Altitudes du continent en IGN69, de la Corse en IGN78C (référence de la Corse) : même grille Lambert-93.
  const noms = [...(await r.text()).matchAll(new RegExp(`<title>(BDALTIV2_2-0_25M_ASC_LAMB93-IGN(?:69|78C)_${dep}_\\d{4}-\\d{2}-\\d{2})</title>`, "g"))]
    .map((m) => m[1])
    .sort();
  if (!noms.length) throw new Error(`Pas de BD ALTI 25 m ASC Lambert-93 pour ${dep}.`);
  return noms.at(-1)!;
}

/** Fichiers téléchargeables d'une livraison (archive .7z, parfois sa somme .md5). */
async function fichiersLivraison(nom: string): Promise<string[]> {
  const r = await fetch(`${FLUX}/${nom}`);
  if (!r.ok) throw new Error(`Flux IGN ${nom} : ${r.status}`);
  return [...(await r.text()).matchAll(/href="([^"]*\/telechargement\/download\/[^"]+)"/g)].map((m) => m[1]);
}

async function telecharger(url: string, fichier: string) {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`${url} : ${r.status}`);
  await pipeline(Readable.fromWeb(r.body as import("node:stream/web").ReadableStream), createWriteStream(fichier));
}

function fichiersAsc(dossier: string): string[] {
  return readdirSync(dossier, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".asc") && f.includes("1_DONNEES_LIVRAISON"))
    .map((f) => join(dossier, f));
}

/** Lit une dalle ASC de l'IGN et la fusionne dans la dalle binaire (les départements voisins se recouvrent). */
function integrer(asc: string): string {
  const texte = readFileSync(asc, "latin1");
  const jetons = texte.split(/\s+/).filter(Boolean);
  const entete: Record<string, number> = {};
  for (let k = 0; k < 12; k += 2) entete[jetons[k].toLowerCase()] = Number(jetons[k + 1]);
  const { ncols, nrows, xllcorner, yllcorner, cellsize, nodata_value } = entete;
  if (ncols !== MAILLES || nrows !== MAILLES || cellsize !== PAS_M) throw new Error(`${asc} : grille inattendue ${JSON.stringify(entete)}`);
  const xMin = xllcorner + PAS_M / 2;
  const yMax = yllcorner + PAS_M / 2 + (MAILLES - 1) * PAS_M;
  const dalleM = MAILLES * PAS_M;
  if (xMin % dalleM !== 0 || yMax % dalleM !== 0) throw new Error(`${asc} : dalle non alignée (${xMin}, ${yMax})`);
  if (jetons.length !== 12 + MAILLES * MAILLES) throw new Error(`${asc} : ${jetons.length - 12} valeurs au lieu de ${MAILLES * MAILLES}`);

  const nom = `${String(xMin / 1000).padStart(4, "0")}_${String(yMax / 1000).padStart(4, "0")}`;
  const chemin = join(DOSSIER, `${nom}.f32`);
  const dalle = lireDalle(chemin) ?? new Float32Array(MAILLES * MAILLES).fill(NaN);
  for (let k = 0; k < MAILLES * MAILLES; k++) {
    const v = Number(jetons[12 + k]);
    if (v !== nodata_value && Number.isNaN(dalle[k])) dalle[k] = v;
  }
  writeFileSync(chemin, new Uint8Array(dalle.buffer));
  return nom;
}

async function importer(dep: string) {
  const fait = join(DOSSIER, `.${dep}`);
  if (existsSync(fait)) return console.log(`${dep} : déjà importé`);
  const nom = await livraison(dep);
  const travail = mkdtempSync(join(DOSSIER, ".import-"));
  try {
    const archive = join(travail, `${nom}.7z`);
    process.stdout.write(`${dep} : téléchargement de ${nom}…`);
    const fichiers = await fichiersLivraison(nom);
    const url7z = fichiers.find((u) => u.endsWith(".7z"));
    if (!url7z) throw new Error(`${nom} : pas d'archive .7z dans la livraison.`);
    await telecharger(url7z, archive);
    // Somme MD5 vérifiée quand l'IGN la publie (pas toujours) ; le format 7z contrôle de toute
    // façon chaque fichier à l'extraction : une archive abîmée fait échouer bsdtar.
    const urlMd5 = fichiers.find((u) => u.endsWith(".md5"));
    if (urlMd5) {
      const r = await fetch(urlMd5);
      if (!r.ok) throw new Error(`${urlMd5} : ${r.status}`);
      const attendu = (await r.text()).trim().split(/\s+/)[0];
      const md5 = createHash("md5").update(readFileSync(archive)).digest("hex");
      if (md5 !== attendu) throw new Error(`${nom}.7z : somme MD5 ${md5}, attendue ${attendu}`);
    }
    execFileSync("bsdtar", ["-xf", archive, "-C", travail]);
    const dalles = fichiersAsc(travail).map(integrer);
    writeFileSync(fait, `${nom}\n${dalles.sort().join("\n")}\n`);
    console.log(` ${dalles.length} dalles`);
  } finally {
    rmSync(travail, { recursive: true, force: true });
  }
}

mkdirSync(DOSSIER, { recursive: true });
const demandes = process.argv.slice(2);
for (const dep of demandes.length ? demandes : DEPARTEMENTS_ROUTEUR) await importer(dep);
console.log(`✓ Altitudes prêtes dans ${DOSSIER}`);
