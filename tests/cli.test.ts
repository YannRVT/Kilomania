// Parcours du développeur : il lance la commande de simulation et lit la sortie.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const racine = fileURLToPath(new URL("..", import.meta.url));
const exec = promisify(execFile);

async function simule(...args: string[]): Promise<string> {
  const { stdout } = await exec(process.execPath, ["simulateur/cli.ts", ...args], { cwd: racine, maxBuffer: 1 << 24 });
  return stdout;
}

// Lancées en parallèle une seule fois, partagées par les tests.
const sorties = {
  graine1: simule("--graine", "1"),
  graine1Bis: simule("--graine", "1"),
  graine2: simule("--graine", "2"),
  dixParKm: simule("--graine", "1", "--param", "pignons.parKm=10"),
};

const PROFILS = ["Gratuit passif", "Gratuit actif", "Acheteur de pignons", "Joueur météo"];

function sectionProfil(sortie: string, libelle: string): string[] {
  const debut = sortie.indexOf(`■ ${libelle}`);
  assert.ok(debut >= 0, `section ${libelle} absente`);
  const fin = sortie.indexOf("■", debut + 1);
  return sortie.slice(debut, fin).split("\n");
}

function kmTotal(sortie: string, libelle: string): string {
  const total = sectionProfil(sortie, libelle).find((l) => l.startsWith("Total"));
  assert.ok(total);
  return total.trim().split(/\s{2,}/)[1];
}

test("P1-C1 : tableau de 30 jours par profil avec km, D+, pignons gagnés, pignons dépensés et niveau", async () => {
  const sortie = await sorties.graine1;
  for (const libelle of PROFILS) {
    const lignes = sectionProfil(sortie, libelle);
    const entete = lignes.find((l) => l.trim().startsWith("Jour"));
    assert.ok(entete, `en-tête absent pour ${libelle}`);
    for (const colonne of ["Km", "D+ (m)", "Pignons gagnés", "Pignons dépensés", "Niveau"]) assert.ok(entete.includes(colonne), colonne);
    const jours = lignes.filter((l) => /^\s*\d+\s{2}/.test(l)).map((l) => Number(l.trim().split(/\s+/)[0]));
    assert.deepEqual(jours, Array.from({ length: 30 }, (_, i) => i + 1));
  }
});

test("P1-C2 : synthèse de chaque critère d'équilibre avec la valeur et OK ou HORS CIBLE", async () => {
  const sortie = await sorties.graine1;
  const synthese = sortie.slice(sortie.indexOf("■ Synthèse"));
  for (const critere of ["Premier équipement", "Plafond d'équipement", "Écart acheteur", "Écart joueur météo"]) {
    const ligne = synthese.split("\n").find((l) => l.startsWith(critere));
    assert.ok(ligne, `critère absent : ${critere}`);
    assert.match(ligne, /\d/, "valeur chiffrée");
    assert.match(ligne, /\s(OK|HORS CIBLE)\s*$/);
  }
});

test("P1-C3 : deux lancements avec la même graine donnent des sorties identiques", async () => {
  assert.equal(await sorties.graine1, await sorties.graine1Bis);
});

test("P1-C4 : une autre graine donne une autre météo et d'autres km pour le joueur météo", async () => {
  const [a, b] = [await sorties.graine1, await sorties.graine2];
  const meteo = (s: string) => s.split("\n").find((l) => l.startsWith("Météo générée"))!.replace(/graine \d+/, "");
  assert.notEqual(meteo(a), meteo(b));
  assert.notEqual(kmTotal(a, "Joueur météo"), kmTotal(b, "Joueur météo"));
});

test("P1-C5 : changer un paramètre (10 pignons par km) change les résultats sans toucher au moteur", async () => {
  const [a, b] = [await sorties.graine1, await sorties.dixParKm];
  const gagnesJour1 = (s: string) => sectionProfil(s, "Gratuit passif").find((l) => /^\s*1\s/.test(l))!.trim().split(/\s{2,}/)[3];
  const g5 = Number(gagnesJour1(a).replace(/\s/g, ""));
  const g10 = Number(gagnesJour1(b).replace(/\s/g, ""));
  assert.ok(g10 > g5 * 1.5, `${g5} → ${g10}`);
});

test("un paramètre inconnu ou mal typé est refusé avec un message clair", async () => {
  await assert.rejects(simule("--param", "pignons.parKmm=10"), /Paramètre inconnu : pignons.parKmm/);
  await assert.rejects(simule("--param", "pignons.parKm=dix"), /Type invalide pour pignons.parKm/);
});

test("P1-C6 (commande) : la vitesse maximale affichée sur le plat ne dépasse pas 52 km/h", async () => {
  const sortie = await simule("vitesse");
  const plat = sortie.split("\n").find((l) => /pente\s+0 %/.test(l))!;
  const v = Number(plat.match(/→\s+([\d,]+) km\/h/)![1].replace(",", "."));
  assert.ok(v <= 52 && v > 42.5, `${v}`);
});

test("P1-C7 (commande) : le journal du passif montre la fringale à 0 % et la reprise à 30 %", async () => {
  const sortie = await simule("--journal", "passif", "--jour", "1");
  assert.match(sortie, /roule → fringale \(énergie 0,0 %\)/);
  assert.match(sortie, /fringale → roule \(énergie 30,\d %\)/);
});

test("erreurs de saisie : un message ✗ d'une ligne, code 2, sans trace de pile", async () => {
  for (const args of [["--frobnicate"], ["--graine"], ["vitese"], ["--journal", "passif", "--jour", "99"], ["--journal", "inconnu"], ["--jour", "2"]]) {
    await assert.rejects(simule(...args), (e: { code: number; stderr: string }) => {
      assert.equal(e.code, 2, args.join(" "));
      assert.match(e.stderr, /^✗ /, args.join(" "));
      assert.doesNotMatch(e.stderr, /node:internal|at .*\(/, args.join(" "));
      return true;
    });
  }
});
