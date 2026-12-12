#!/usr/bin/env node
/**
 * Local QA only: write ~60 months of real processEconomyMonth observations
 * so Statistics charts can be reviewed. Does not rewind calendar ticks.
 *
 *   QA_STATS_SEED=1 DATABASE_URL=... node scripts/seed-stats-history-qa.mjs
 *
 * Never run against production Render automatically.
 */
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

if (process.env.QA_STATS_SEED !== "1") {
  console.error("Set QA_STATS_SEED=1 to confirm local QA seeding.");
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL required");
  process.exit(1);
}
if (/onrender\.com|render\.com/i.test(url)) {
  console.error("Refusing to seed against a Render database URL.");
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
try {
  const { register } = await import("tsx/esm/api");
  register();
} catch {
  /* ok */
}

const { createDb } = await import(pathToFileURL(path.join(root, "packages/db/src/index.ts")).href);
const { advanceStatisticsForTick } = await import(
  pathToFileURL(path.join(root, "packages/db/src/services/statistics-authoritative.ts")).href
);
const { worldState } = await import(pathToFileURL(path.join(root, "packages/db/src/schema/index.ts")).href);

const db = createDb(url);
const [ws] = await db.select().from(worldState).limit(1);
if (!ws) {
  console.error("World not initialized");
  process.exit(1);
}

const startTick = Math.max(Number(ws.tickIndex) + 1, 9000);
let written = 0;
for (let i = 0; i < 60; i++) {
  const year = 2028 + Math.floor(i / 12);
  const month = (i % 12) + 1;
  const gameDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const tick = startTick + i;
  const result = await advanceStatisticsForTick(db, tick, gameDate);
  if (result.advanced) written += 1;
  else if (result.reason === "already") written += 1;
  else console.warn("tick", tick, result);
}

console.log(JSON.stringify({ ok: true, written, startTick, months: 60 }, null, 2));
process.exit(0);
