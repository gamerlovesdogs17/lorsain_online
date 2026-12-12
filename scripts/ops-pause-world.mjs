#!/usr/bin/env node
/**
 * Safe ops: pause the current world without changing calendar, tick, or history.
 * Uses the same authoritative deadline-freeze path as admin pauseWorld.
 *
 *   DATABASE_URL=... node scripts/ops-pause-world.mjs
 *   DATABASE_URL=... REASON="maintenance" node scripts/ops-pause-world.mjs
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

const reason =
  (process.env.REASON ?? "Ops pause (calendar preserved)").trim() ||
  "Ops pause (calendar preserved)";

try {
  const { register } = await import("tsx/esm/api");
  register();
} catch {
  /* tsx may already be active via pnpm exec */
}

const { createDb } = await import(
  pathToFileURL(path.join(root, "packages/db/src/index.ts")).href
);
const { pauseWorldAuthoritative, getWorldTiming } = await import(
  pathToFileURL(path.join(root, "packages/db/src/services/world-timing-authoritative.ts")).href
);

const db = createDb(url);
const before = await getWorldTiming(db);
const result = await pauseWorldAuthoritative(db, {
  reason,
  actorAccountId: null,
  eventType: "admin.world_paused_ops",
});
const after = await getWorldTiming(db);

console.log(
  JSON.stringify(
    {
      ok: true,
      alreadyPaused: result.alreadyPaused,
      paused: after.paused,
      freezeCount: result.freezeCount,
      gameDate: after.gameDate,
      tickIndex: after.tickIndex,
      beforePaused: before.paused,
    },
    null,
    2,
  ),
);

process.exit(0);
void createRequire;
