/**
 * Additive backfill: restore the 15 canonical Terena factions, opening
 * memberships, NPP chair links and 16-issue platforms on an existing world.
 * Preserves live platform edits and gameplay membership moves.
 *
 * Usage: npx tsx scripts/migrations/backfill-terena-factions.ts --database <name>
 */
import fs from "node:fs";
import path from "node:path";
import { connectDb, closeDb } from "../utils/db";
import { seedCanonicalFactions } from "@/lib/countries/ter/seedCanonicalFactions";

function readArg(name: string): string | null {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? (process.argv[index + 1] ?? null) : null;
}

function profileDatabase(): string | null {
  try {
    const file = path.join(process.cwd(), ".cache/lorsain-dev/profiles/terena.json");
    if (!fs.existsSync(file)) return null;
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { database?: string };
    return parsed.database ?? null;
  } catch {
    return null;
  }
}

async function main() {
  const database = readArg("database") ?? profileDatabase();
  if (!database) {
    throw new Error("Pass --database <name> or configure the local terena profile");
  }
  const db = await connectDb(database);
  const result = await seedCanonicalFactions(db);
  console.log(
    JSON.stringify(
      {
        database,
        caucusesInserted: result.caucusesInserted,
        caucusesPreserved: result.caucusesPreserved,
        partiesUpdated: result.partiesUpdated,
        membershipsInserted: result.membershipsInserted,
        nppsAssigned: result.nppsAssigned,
        chairsAssigned: result.chairsAssigned,
      },
      null,
      2
    )
  );
  await closeDb();
}

main().catch(async (error) => {
  console.error(error);
  await closeDb().catch(() => {});
  process.exit(1);
});
