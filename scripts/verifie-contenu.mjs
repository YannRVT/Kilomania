// Contrôles légers du contenu (projet « contenu seul »).
// Usage : node scripts/verifie-contenu.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const racine = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const erreurs = [];

// Markdown suivis ou à suivre par git : les dossiers ignorés (app/ios généré, donnees/, node_modules) restent hors contrôle.
const fichiers = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "*.md"], { cwd: racine, encoding: "utf8" })
  .split("\n")
  .filter(Boolean)
  .map((f) => join(racine, f))
  .filter((f) => existsSync(f));

// 1. Fichiers non vides et liens relatifs valides
for (const f of fichiers) {
  const texte = readFileSync(f, "utf8");
  if (!texte.trim()) erreurs.push(`${f} : fichier vide`);
  for (const [, cible] of texte.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:|#)/.test(cible)) continue;
    const chemin = decodeURIComponent(cible.split("#")[0]);
    if (!existsSync(resolve(dirname(f), chemin))) erreurs.push(`${f} : lien cassé vers ${cible}`);
  }
}

// 2. Identifiants de critères du PLAN
const plan = join(racine, "docs", "PLAN.md");
let nbCriteres = 0;
if (existsSync(plan)) {
  let phase = null;
  const vus = new Set();
  const parPhase = new Map();
  for (const ligne of readFileSync(plan, "utf8").split(/\r?\n/)) {
    const titre = ligne.match(/^## Phase (\d+)/);
    if (titre) phase = Number(titre[1]);
    const crit = ligne.match(/^- \[[ x]\] \*\*P(\d+)-C(\d+)\*\*/);
    if (!crit) continue;
    const [p, c] = [Number(crit[1]), Number(crit[2])];
    const id = `P${p}-C${c}`;
    nbCriteres++;
    if (vus.has(id)) erreurs.push(`PLAN : identifiant en double ${id}`);
    vus.add(id);
    if (p !== phase) erreurs.push(`PLAN : ${id} placé dans la phase ${phase}`);
    const attendu = (parPhase.get(p) ?? 0) + 1;
    if (c !== attendu) erreurs.push(`PLAN : ${id} attendu P${p}-C${attendu}`);
    parPhase.set(p, c);
  }
  if (nbCriteres === 0) erreurs.push("PLAN : aucun critère P<n>-C<n> trouvé");
}

if (erreurs.length) {
  console.error(`✗ ${erreurs.length} problème(s)\n` + erreurs.map((e) => `  - ${e}`).join("\n"));
  process.exit(1);
}
console.log(`✓ ${fichiers.length} fichiers Markdown, liens OK, ${nbCriteres} critères du PLAN bien identifiés`);
