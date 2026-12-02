// Exporte le rapport d'équilibrage en JSON ({rows, criteres, meta}) pour le tableau de bord.
//   node simulateur/export.ts [--graine N] [--sortie fichier.json] [--param chemin=valeur]…
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chargerParametres } from "./parametres.ts";
import { criteres } from "./rapport.ts";
import { LIBELLES, PROFILS, simulerProfil, type NomProfil, type ResultatProfil } from "./simulation.ts";

const { values } = parseArgs({
  options: { graine: { type: "string" }, sortie: { type: "string" }, param: { type: "string", multiple: true } },
});
const p = chargerParametres({ surcharges: values.param });
const graine = Number(values.graine ?? p.simulation.graine);
const jours = p.simulation.jours;

const resultats = {} as Record<NomProfil, ResultatProfil>;
for (const profil of PROFILS)
  resultats[profil] = simulerProfil(profil, p, {
    graine,
    jours,
    joursMaxPlafond: profil === "actif" ? p.simulation.joursMaxPlafond : undefined,
  });

const arrondi = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const rows = PROFILS.flatMap((profil) =>
  resultats[profil].jours.slice(0, jours).map((l) => ({
    profil: LIBELLES[profil],
    jour: l.jour,
    km: arrondi(l.km),
    dplus: Math.round(l.dplus),
    gagnes: l.gagnes,
    depenses: l.depenses,
    achetes: l.achetes,
    solde: l.solde,
    niveau: l.niveau,
    heuresRoute: arrondi(l.heuresRoulees),
    heuresFringale: arrondi(l.heuresFringale),
    ravito: Math.round(l.ravito),
    equipement: l.equipement || "",
  })),
);
const crit = criteres(resultats, p, jours).map((c) => ({ ...c, verdict: c.ok ? "OK" : "HORS CIBLE" }));
const code = readFileSync(fileURLToPath(import.meta.url), "utf8");
const sortie = {
  rows,
  criteres: crit,
  meta: [
    { label: "export.ts", value: code, type: "code", lang: "typescript" },
    { label: "Commande", value: `node simulateur/export.ts --graine ${graine}${(values.param ?? []).map((x) => ` --param ${x}`).join("")}` },
    { label: "Graine", value: String(graine) },
    { label: "Paramètres", value: "config/parametres.json (dépôt Kilomania)" },
    { label: "Généré le", value: new Date().toISOString() },
  ],
};
const json = JSON.stringify(sortie);
if (values.sortie) writeFileSync(values.sortie, json);
else process.stdout.write(json);
