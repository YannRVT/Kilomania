// Commande du simulateur d'équilibrage.
//
//   npm run simule                               30 jours, 4 profils, graine du fichier de paramètres
//   npm run simule -- --graine 7                 autre météo et autre monde
//   npm run simule -- --param pignons.parKm=10   surcharge ponctuelle d'un paramètre
//   npm run simule -- --params mon-reglage.json  surcharge depuis un fichier
//   npm run simule -- --journal passif --jour 1  événements d'un profil (fringale, reprise…)
//   npm run simule -- vitesse                    vitesse maximale possible (niveau 50, tout au max)
import { parseArgs } from "node:util";
import { facteurPente } from "../moteur/regles.ts";
import { vitesse } from "../moteur/regles.ts";
import { EMPLACEMENTS, type Parametres } from "../moteur/parametres.ts";
import { chargerParametres } from "./parametres.ts";
import { journal, resumeMeteo, synthese, tableauProfil } from "./rapport.ts";
import { debutSimulation, PROFILS, simulerProfil, type NomProfil, type ResultatProfil } from "./simulation.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    graine: { type: "string" },
    jours: { type: "string" },
    param: { type: "string", multiple: true },
    params: { type: "string" },
    journal: { type: "string" },
    jour: { type: "string" },
    aide: { type: "boolean", short: "h" },
  },
});

if (values.aide) {
  console.log(
    "Usage : npm run simule -- [vitesse] [--graine N] [--jours N] [--param chemin=valeur]… [--params fichier.json] [--journal profil --jour N]",
  );
  process.exit(0);
}

let p: Parametres;
try {
  p = chargerParametres({ fichier: values.params, surcharges: values.param });
} catch (e) {
  console.error(`✗ ${(e as Error).message}`);
  process.exit(2);
}

if (positionals[0] === "vitesse") {
  const equipement = Object.fromEntries(
    EMPLACEMENTS.map((e) => [e, p.equipement.emplacements[e].prix.length]),
  ) as Record<(typeof EMPLACEMENTS)[number], number>;
  const v = (pente: number) =>
    vitesse(
      {
        niveau: p.xp.niveauMax,
        equipement,
        enForme: true,
        energie: 100,
        pente,
        facteurMeteo: p.meteo.ventFacteurMax,
        obscurite: false,
        palierGrimpeur: p.profilsCoureur.grimpeur.seuilsCols.length,
      },
      p,
    );
  console.log(`Coureur niveau ${p.xp.niveauMax}, équipement au maximum, en forme, énergie 100 %, vent de dos maximal\n`);
  for (const pente of [0, 3, 7, -3, -6, -10, -15]) {
    console.log(
      `  pente ${String(pente).padStart(3)} %  →  ${v(pente).toFixed(1).replace(".", ",")} km/h` +
        `  (facteur pente ×${facteurPente(pente, p).toFixed(2).replace(".", ",")})`,
    );
  }
  console.log(`\nPlafond sur le plat : ${p.vitesse.plafondPlatKmh} km/h · en descente : ${p.vitesse.plafondDescenteKmh} km/h`);
  process.exit(0);
}

const graine = Number(values.graine ?? p.simulation.graine);
const jours = Number(values.jours ?? p.simulation.jours);
if (!Number.isInteger(graine) || !Number.isInteger(jours) || jours < 1) {
  console.error("✗ --graine et --jours doivent être des entiers (jours ≥ 1).");
  process.exit(2);
}

const resultats = {} as Record<NomProfil, ResultatProfil>;
for (const profil of PROFILS) {
  resultats[profil] = simulerProfil(profil, p, {
    graine,
    jours,
    joursMaxPlafond: profil === "actif" ? p.simulation.joursMaxPlafond : undefined,
  });
}

console.log(`Kilomania — simulateur d'équilibrage · graine ${graine} · ${jours} jours · départ ${p.simulation.dateDepart.slice(0, 10)}`);

if (values.journal) {
  const profil = values.journal as NomProfil;
  if (!PROFILS.includes(profil)) {
    console.error(`✗ Profil inconnu : ${profil} (${PROFILS.join(", ")})`);
    process.exit(2);
  }
  const jour = Number(values.jour ?? 1);
  const debut = debutSimulation(p);
  console.log(`\n■ Journal du profil ${profil}, jour ${jour}\n`);
  console.log(journal(resultats[profil].evenements, p.simulation.decalageHoraireMin, debut, debut + (jour - 1) * 1440, debut + jour * 1440));
  process.exit(0);
}

for (const profil of PROFILS) console.log(tableauProfil(resultats[profil], jours));
console.log(synthese(resultats, p, jours));
console.log(resumeMeteo(graine, p, debutSimulation(p), jours));
