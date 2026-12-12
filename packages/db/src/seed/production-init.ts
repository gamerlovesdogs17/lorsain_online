/**
 * Production world initialization — Phase 5A.
 *
 * - Runs only when the world is uninitialized (`world_state.metadata.worldInitialized`).
 * - Seeds canonical parties, geography, ~530 NPC figures, Assembly seats, executive offices,
 *   starting calendar, and simulation state.
 * - NEVER imports QA accounts, test politicians, messages, or bills.
 * - Idempotent: a second run is a no-op when already initialized.
 *
 * CLI: `pnpm prod:init` or `node scripts/prod-init.mjs`
 */
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { createDb, type Database } from "../index";
import { accounts } from "../schema/accounts";
import { sql } from "drizzle-orm";
import {
  isWorldInitialized,
  markWorldInitialized,
  seedCanonWorld,
  type CanonSeedResult,
} from "./canon-world";
import { countActivePoliticalFigures, inspectPopulation } from "../services/population-authoritative";

export type ProductionInitResult = {
  skipped: boolean;
  reason?: string;
  seed?: CanonSeedResult;
  countedTowardTarget?: number;
  softActiveTarget?: number;
};

/** Usernames / patterns that must never appear from production init. */
export const QA_USERNAME_PATTERNS = [/^qa_/i, /^test_/i, /^e2e_/i, /^perf_/i, /^life_/i] as const;

export function looksLikeQaUsername(username: string): boolean {
  return QA_USERNAME_PATTERNS.some((re) => re.test(username));
}

/** True when disposable QA politicians from the dev seed path are present. */
export async function hasQaFixturePoliticians(db: Database): Promise<boolean> {
  const rows = await db.execute(sql`
    select 1 as n from politicians
    where canon_seed_id like 'QA_%' or full_name ilike '%(QA)%'
    limit 1
  `);
  return (rows as unknown as unknown[]).length > 0;
}

/**
 * Production initialization. Safe to re-run: second call is a no-op when
 * `worldInitialized` is already true.
 *
 * Refuses to mark a world production-clean if QA fixtures are present —
 * use a fresh database for empty-DB production init.
 */
export async function runProductionInit(
  db: Database,
  opts: { log?: (msg: string) => void } = {},
): Promise<ProductionInitResult> {
  const log = opts.log ?? console.log;

  if (await isWorldInitialized(db)) {
    log("Production init: world already initialized — running additive canon repairs only.");
    const { repairCanonicalCabinetAppointments, ensureCanonicalExecutiveHolders } = await import(
      "../services/canon-officeholders-repair"
    );
    const { ensureBaselineStatistics } = await import("../services/statistics-authoritative");
    const exec = await ensureCanonicalExecutiveHolders(db);
    const cabinet = await repairCanonicalCabinetAppointments(db);
    await ensureBaselineStatistics(db);
    log(
      `Additive repair: president=${exec.presidentRepaired} speaker=${exec.speakerRepaired} ` +
        `cabinetAppointed=${cabinet.appointed} cabinetSkipped=${cabinet.skippedLive}`,
    );
    const counted = await countActivePoliticalFigures(db);
    return {
      skipped: true,
      reason: "already_initialized",
      countedTowardTarget: counted,
      softActiveTarget: WORLD_CONFIG.population.softActiveTarget,
    };
  }

  if (await hasQaFixturePoliticians(db)) {
    log(
      "Production init REFUSED: QA fixture politicians are present. " +
        "Use a clean database for production init (do not run `pnpm db:seed` on prod).",
    );
    return {
      skipped: true,
      reason: "qa_fixtures_present",
      softActiveTarget: WORLD_CONFIG.population.softActiveTarget,
    };
  }

  log("Production init: uninitialized world — seeding canonical state…");
  const seed = await seedCanonWorld(db, { mode: "production", log });
  await markWorldInitialized(db, { source: "production-init", production: true });

  const inspection = await inspectPopulation(db);
  log(
    `Production init complete. activeFigures=${inspection.countedTowardTarget} ` +
      `softTarget=${inspection.softActiveTarget} (delta ${inspection.deltaFromTarget}).`,
  );

  return {
    skipped: false,
    seed,
    countedTowardTarget: inspection.countedTowardTarget,
    softActiveTarget: inspection.softActiveTarget,
  };
}

/** Read-only checks used by integrity tests and ops. */
export async function assertProductionWorldIntegrity(db: Database): Promise<{
  ok: boolean;
  errors: string[];
}> {
  const errors: string[] = [];

  if (!(await isWorldInitialized(db))) {
    errors.push("world_state.metadata.worldInitialized is not true");
  }

  const allAccounts = await db.select({ username: accounts.username }).from(accounts);
  for (const row of allAccounts) {
    if (looksLikeQaUsername(row.username)) {
      errors.push(`QA/test username present: ${row.username}`);
    }
  }

  const qaPoliticians = await db.execute(sql`
    select canon_seed_id as "canonSeedId", full_name as "fullName"
    from politicians
    where canon_seed_id like 'QA_%' or full_name ilike '%(QA)%'
    limit 20
  `);
  for (const row of qaPoliticians as unknown as Array<{ canonSeedId: string | null; fullName: string }>) {
    errors.push(`QA fixture politician present: ${row.canonSeedId ?? row.fullName}`);
  }

  const inspection = await inspectPopulation(db);
  if (inspection.humansInReserve !== 0) {
    errors.push(`humansInReserve must be 0, got ${inspection.humansInReserve}`);
  }
  const target = WORLD_CONFIG.population.softActiveTarget;
  // Soft target: at fresh init expect exact canon roster ≈ soft target (±5 for playtest drift).
  if (Math.abs(inspection.countedTowardTarget - target) > 5) {
    errors.push(
      `population soft target drift: counted=${inspection.countedTowardTarget} target=${target}`,
    );
  }

  return { ok: errors.length === 0, errors };
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is required");
    process.exit(1);
  }
  const db = createDb(url);
  const result = await runProductionInit(db);
  if (result.reason === "qa_fixtures_present") {
    process.exit(2);
  }
  if (!result.skipped) {
    const check = await assertProductionWorldIntegrity(db);
    if (!check.ok) {
      console.error("Post-init integrity failed:", check.errors);
      process.exit(1);
    }
  }
  process.exit(0);
}

const isDirect =
  typeof process.argv[1] === "string" &&
  (process.argv[1].includes("production-init") || process.argv[1].endsWith("production-init.ts"));

if (isDirect) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
