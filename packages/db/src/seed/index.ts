/**
 * Local / QA development seed.
 *
 * Seeds canonical world + disposable QA politician fixtures.
 * For production / closed-beta empty DB, use `pnpm prod:init` instead
 * (`packages/db/src/seed/production-init.ts`) — that path never inserts QA data.
 *
 *   pnpm db:seed          → this file (dev + QA fixtures)
 *   pnpm prod:init        → production-init only
 */
import { createDb } from "../index";
import { markWorldInitialized, seedCanonWorld } from "./canon-world";
import { QA_POLITICIAN_FIXTURES, seedQaPoliticianFixtures } from "./qa-fixtures";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is required");
    process.exit(1);
  }
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_QA_SEED_IN_PROD !== "true") {
    console.error(
      "Refusing QA/dev seed in production. Use `pnpm prod:init` for production world initialization.",
    );
    process.exit(1);
  }

  const db = createDb(url);
  console.log("Dev/QA seed — canonical world + disposable fixtures…");
  console.log("(Production empty-DB path: pnpm prod:init — never imports QA fixtures.)");

  await seedCanonWorld(db, { mode: "dev", log: console.log });
  const qaInserted = await seedQaPoliticianFixtures(db);
  console.log(`  qa fixtures: ${QA_POLITICIAN_FIXTURES.length} ensured (${qaInserted} newly inserted)`);

  await markWorldInitialized(db, { source: "dev-seed", production: false });
  console.log("  worldInitialized: true (initSource=dev-seed)");
  console.log("Seed complete.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
