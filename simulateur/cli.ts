// Commande du simulateur d'équilibrage.
//
//   npm run simule                               30 jours, 4 profils, graine du fichier de paramètres
//   npm run simule -- --graine 7                 autre météo et autre monde
//   npm run simule -- --param pignons.parKm=10   surcharge ponctuelle d'un paramètre
//   npm run simule -- --params mon-reglage.json  surcharge depuis un fichier
//   npm run simule -- --journal passif --jour 1  événements d'un profil (fringale, reprise…)
//   npm run simule -- vitesse                    vitesse maximale possible (niveau 50, tout au max)
import { parseArgs } from "node:util";
import { facteurPente, vitesse } from "../moteur/regles.ts";
import { EMPLACEMENTS, type Parametres } from "../moteur/parametres.ts";
import { chargerParametres } from "./parametres.ts";
import { journal, resumeMeteo, synthese, tableauProfil } from "./rapport.ts";
import { simulerRapport } from "./rapport-complet.ts";
import { debutSimulation, PROFILS, simulerProfil, type NomProfil } from "./simulation.ts";

const USAGE =
  "Usage : npm run simule -- [vitesse] [--graine N] [--jours N] [--param chemin=valeur]… [--params fichier.json] [--journal profil --jour N]";

function erreur(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(2);
}

let arguments_: ReturnType<typeof lireArguments>;
function lireArguments() {
  return parseArgs({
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
}
try {
  arguments_ = lireArguments();
} catch (e) {
  const option = /'([^']+)'/.exec((e as Error).message)?.[1];
  erreur(`${option ? `Option inconnue ou incomplète : ${option}` : (e as Error).message}\n  ${USAGE}`);
}
const { values, positionals } = arguments_;
if (positionals.length > 1 || (positionals[0] !== undefined && positionals[0] !== "vitesse"))
  erreur(`Sous-commande inconnue : ${positionals.join(" ")} (seule « vitesse » existe)\n  ${USAGE}`);

if (values.aide) {
  console.log(USAGE);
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

if (values.jour !== undefined && !values.journal) erreur("--jour s'utilise avec --journal <profil>.");
if (values.journal) {
  const profil = values.journal as NomProfil;
  if (!PROFILS.includes(profil)) erreur(`Profil inconnu : ${profil} (${PROFILS.join(", ")})`);
  const jour = Number(values.jour ?? 1);
  if (!Number.isInteger(jour) || jour < 1 || jour > jours)
    erreur(`--jour doit être un entier entre 1 et ${jours} (la durée simulée ; voir --jours).`);
  const r = simulerProfil(profil, p, { graine, jours });
  const debut = debutSimulation(p);
  console.log(`Kilomania — simulateur d'équilibrage · graine ${graine} · ${jours} jours · départ ${p.simulation.dateDepart.slice(0, 10)}`);
  console.log(`\n■ Journal du profil ${profil}, jour ${jour}\n`);
  console.log(journal(r.evenements, p.simulation.decalageHoraireMin, debut, debut + (jour - 1) * 1440, debut + jour * 1440));
  process.exit(0);
}

const rapport = await simulerRapport(p, graine, jours);

console.log(`Kilomania — simulateur d'équilibrage · graine ${graine} · ${jours} jours · départ ${p.simulation.dateDepart.slice(0, 10)}`);
for (const profil of PROFILS) console.log(tableauProfil(rapport.principal[profil], jours));
console.log(synthese(rapport, p));
console.log(resumeMeteo(graine, p, debutSimulation(p), jours));
