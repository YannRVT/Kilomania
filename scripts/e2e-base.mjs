// Prépare la base Supabase locale des tests de bout en bout (npm run e2e:base).
// Démarre Supabase dans Docker, applique les migrations, importe les communes si la table est vide,
// et écrit .env.e2e (clés de la base locale). Option --reset : base remise à zéro avant tout.
// Les tests ne touchent jamais le projet en ligne : une suite complète relit des itinéraires
// de 200 Ko des milliers de fois, de quoi épuiser le transfert du plan gratuit.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const RACINE = fileURLToPath(new URL("..", import.meta.url));
const sb = (...args) => execFileSync("supabase", args, { cwd: RACINE, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const etape = (texte) => console.log(`→ ${texte}`);

// `supabase link` recopie la version de PostgREST du projet en ligne (v17.1), qui n'est pas publiée
// en image Docker : sans ce fichier, la CLI prend son image par défaut.
const versionRest = `${RACINE}supabase/.temp/rest-version`;
if (existsSync(versionRest)) rmSync(versionRest);

etape("Supabase local (Docker)");
if (spawnSync("supabase", ["status"], { cwd: RACINE, stdio: "ignore" }).status !== 0) sb("start");

if (process.argv.includes("--reset")) {
  etape("Remise à zéro de la base locale et migrations");
  sb("db", "reset", "--local", "--no-seed");
} else {
  etape("Migrations en attente");
  sb("migration", "up", "--local");
}

const s = JSON.parse(sb("status", "-o", "json"));
const env = { SUPABASE_URL: s.API_URL, SUPABASE_PUBLISHABLE_KEY: s.PUBLISHABLE_KEY, SUPABASE_SECRET_KEY: s.SECRET_KEY };
writeFileSync(
  `${RACINE}.env.e2e`,
  "# Écrit par npm run e2e:base : base Supabase locale des tests (clés de démonstration de Supabase local).\n" +
    Object.entries(env)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n") +
    "\n",
);
etape(`.env.e2e écrit (${env.SUPABASE_URL})`);

const r = await fetch(`${env.SUPABASE_URL}/rest/v1/villes?select=code&limit=1`, { headers: { apikey: env.SUPABASE_SECRET_KEY } });
const villes = r.ok ? await r.json() : [];
if (villes.length) etape("Communes déjà importées");
else {
  etape("Import des communes");
  execFileSync("node", ["serveur/import-villes.ts"], { cwd: RACINE, stdio: "inherit", env: { ...process.env, ...env } });
}
console.log("✓ Base locale prête : npm run e2e");
