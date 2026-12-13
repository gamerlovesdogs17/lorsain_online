#!/usr/bin/env node
/**
 * Phase 9L — headless simulation runner.
 *
 * Advances authoritative processing ticks (forceDue) on an ISOLATED database.
 * Reuses @lorsain/db processing-advance — same month-boundary stats + NPC ledger
 * as the live sim-worker.
 *
 * NEVER point DATABASE_URL at production.
 *
 * Usage:
 *   DATABASE_URL=postgres://…/lorsain_phase9_sim \
 *     pnpm exec tsx ../../scripts/sim/run-headless.mjs --months=12 --seed=run1
 *
 * Or from repo root via package script once added.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDb } from "@lorsain/db";
import { worldState } from "@lorsain/db/schema";
import { headlessAdvanceMonths } from "@lorsain/db/services/processing-advance";
import { collectHeadlessDiagnostics } from "@lorsain/db/services/headless-diagnostics";
import { updateWorldMetadata } from "@lorsain/db/services/world-metadata";
import { DEFAULT_NPC_AUTONOMY } from "@lorsain/sim-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function parseArgs(argv) {
  const out = { months: 1, seed: "default", autonomy: "standard", outDir: null };
  for (const a of argv.slice(2)) {
    if (a.startsWith("--months=")) out.months = Math.max(0, Number(a.slice(9)) || 0);
    else if (a.startsWith("--seed=")) out.seed = a.slice(7);
    else if (a.startsWith("--autonomy=")) out.autonomy = a.slice(11);
    else if (a.startsWith("--out=")) out.outDir = a.slice(6);
  }
  return out;
}

function assertNotProductionUrl(url) {
  const u = url.toLowerCase();
  if (u.includes("render.com") || u.includes("amazonaws.com") || u.includes("neon.tech")) {
    console.error("[headless] Refusing cloud/production-looking DATABASE_URL");
    process.exit(2);
  }
  if (process.env.ALLOW_HEADLESS_ON_REMOTE === "true") return;
  if (!u.includes("127.0.0.1") && !u.includes("localhost")) {
    console.error(
      "[headless] DATABASE_URL must be localhost unless ALLOW_HEADLESS_ON_REMOTE=true",
    );
    process.exit(2);
  }
}

async function main() {
  const args = parseArgs(process.argv);
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL required");
    process.exit(1);
  }
  assertNotProductionUrl(url);

  const db = createDb(url);
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) {
    console.error("[headless] no world_state — migrate + seed/init this isolated DB first");
    process.exit(1);
  }

  await updateWorldMetadata(db, (meta) => {
    const next = { ...meta };
    if (!next.officialStartedAt) next.officialStartedAt = new Date().toISOString();
    if (next.worldInitialized !== true) next.worldInitialized = true;
    if (next.paused === true) next.paused = false;
    next.npcAutonomy = {
      ...DEFAULT_NPC_AUTONOMY,
      level: args.autonomy,
      categories: DEFAULT_NPC_AUTONOMY.categories,
    };
    next.headless = {
      seed: args.seed,
      startedAt: new Date().toISOString(),
    };
    return next;
  });

  const before = await collectHeadlessDiagnostics(db);
  console.log("[headless] before", JSON.stringify(before, null, 2));

  const result = await headlessAdvanceMonths(db, {
    months: args.months,
    seed: args.seed,
  });
  console.log("[headless] advance", result);

  const after = await collectHeadlessDiagnostics(db);
  console.log("[headless] after", JSON.stringify(after, null, 2));

  const outDir =
    args.outDir ??
    path.join(root, "docs", "phase9", "sim-runs", `${args.seed}-${Date.now()}`);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, "report.json"),
    JSON.stringify({ args, before, result, after }, null, 2),
  );
  console.log(`[headless] wrote ${path.join(outDir, "report.json")}`);
  process.exit(result.stoppedReason && result.advanced === 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
