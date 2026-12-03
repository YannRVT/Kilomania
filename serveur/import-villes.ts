// Import des communes de France métropolitaine (geo.api.gouv.fr) dans la table villes.
// Idempotent : relancer met à jour noms, populations et positions. Usage : npm run import-villes
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const RACINE = fileURLToPath(new URL("..", import.meta.url));
try {
  process.loadEnvFile(`${RACINE}.env.local`);
} catch {
  // variables déjà présentes
}
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  console.error("✗ SUPABASE_URL et SUPABASE_SECRET_KEY sont requis (.env.local).");
  process.exit(2);
}

interface Commune {
  code: string;
  nom: string;
  population?: number;
  centre?: { coordinates: [number, number] };
}

const r = await fetch("https://geo.api.gouv.fr/communes?fields=nom,code,population,centre&format=json");
if (!r.ok) throw new Error(`geo.api.gouv.fr : ${r.status}`);
const communes = ((await r.json()) as Commune[]).filter((c) => c.centre && !c.code.startsWith("97"));
console.log(`${communes.length} communes de métropole`);

const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const LOT = 1000;
for (let i = 0; i < communes.length; i += LOT) {
  const lignes = communes.slice(i, i + LOT).map((c) => ({
    code: c.code,
    nom: c.nom,
    population: c.population ?? 0,
    lieu: `SRID=4326;POINT(${c.centre!.coordinates[0]} ${c.centre!.coordinates[1]})`,
  }));
  const { error } = await db.from("villes").upsert(lignes, { onConflict: "code" });
  if (error) throw new Error(`Lot ${i} : ${error.message}`);
  process.stdout.write(`\r${Math.min(i + LOT, communes.length)} / ${communes.length}`);
}
console.log("\n✓ Villes importées");
