/**
 * Phase 9L — headless simulation runner (package-local for workspace resolution).
 *
 *   DATABASE_URL=postgres://…/lorsain_phase9_sim \
 *     pnpm sim:headless -- --months=12 --seed=run1
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDb } from "../index";
import { worldState } from "../schema";
import { headlessAdvanceMonths } from "../services/processing-advance";
import { collectHeadlessDiagnostics } from "../services/headless-diagnostics";
import { updateWorldMetadata } from "../services/world-metadata";
import {
  categoriesForLevel,
  DEFAULT_NPC_AUTONOMY,
  ensureInjectedClock,
  type NpcAutonomyLevel,
} from "@lorsain/sim-core";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

function parseArgs(argv: string[]) {
  const out = {
    months: 1,
    seed: "default",
    autonomy: "standard" as NpcAutonomyLevel,
    outDir: null as string | null,
  };
  for (const a of argv.slice(2)) {
    if (a.startsWith("--months=")) out.months = Math.max(0, Number(a.slice(9)) || 0);
    else if (a.startsWith("--seed=")) out.seed = a.slice(7);
    else if (a.startsWith("--autonomy=")) {
      const v = a.slice(11);
      if (v === "off" || v === "minimal" || v === "standard" || v === "full") out.autonomy = v;
    } else if (a.startsWith("--out=")) out.outDir = a.slice(6);
  }
  return out;
}

function assertNotProductionUrl(url: string) {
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
    console.error("[headless] no world_state — migrate + prod:init this isolated DB first");
    process.exit(1);
  }

  await updateWorldMetadata(db, (meta) => {
    let next = { ...meta };
    if (!next.officialStartedAt) next.officialStartedAt = new Date().toISOString();
    if (next.worldInitialized !== true) next.worldInitialized = true;
    if (next.paused === true) next.paused = false;
    next.npcAutonomy = {
      level: args.autonomy,
      categories: categoriesForLevel(args.autonomy),
    };
    next.headless = {
      seed: args.seed,
      startedAt: new Date().toISOString(),
    };
    next = ensureInjectedClock(next, new Date().toISOString());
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
    path.join(repoRoot, "docs", "phase9", "sim-runs", `${args.seed}-${Date.now()}`);
  const absOut = path.isAbsolute(outDir) ? outDir : path.join(repoRoot, outDir);
  fs.mkdirSync(absOut, { recursive: true });
  fs.writeFileSync(
    path.join(absOut, "report.json"),
    JSON.stringify({ args, before, result, after, defaults: DEFAULT_NPC_AUTONOMY }, null, 2),
  );
  console.log(`[headless] wrote ${path.join(absOut, "report.json")}`);
  process.exit(result.stoppedReason && result.advanced === 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
