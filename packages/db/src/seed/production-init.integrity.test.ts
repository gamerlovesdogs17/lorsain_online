/**
 * Phase 5A — production initialization integrity.
 * Helper assertions always run. Live Postgres cases require DATABASE_URL.
 *
 * Empty-DB verify (recommended):
 *   1. Point DATABASE_URL at a fresh migrated database
 *   2. pnpm prod:init
 *   3. pnpm prod:init   # no-op
 *   4. pnpm --filter @lorsain/db exec vitest run src/seed/production-init.integrity.test.ts
 */
import { describe, expect, it, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { CANON_FIGURES } from "@lorsain/content/starting-figures";
import { createDb } from "../index";
import { accounts } from "../schema";
import {
  assertHumanNeverBecomesNpc,
  HumanBecomesNpcError,
  inspectPopulation,
  isEligibleForElectionOrAppointment,
  maySimulateAsNpc,
} from "../services/population-authoritative";
import {
  assertProductionWorldIntegrity,
  hasQaFixturePoliticians,
  looksLikeQaUsername,
  runProductionInit,
} from "./production-init";
import { isWorldInitialized, readWorldMeta } from "./canon-world";
import { worldState } from "../schema/geography";
import { QA_POLITICIAN_FIXTURES } from "./qa-fixtures";

const here = dirname(fileURLToPath(import.meta.url));

describe("production init helpers (no DB)", () => {
  it("soft target stays 530 and matches canon figure count", () => {
    expect(WORLD_CONFIG.population.softActiveTarget).toBe(530);
    expect(CANON_FIGURES.length).toBe(WORLD_CONFIG.population.softActiveTarget);
  });

  it("rejects QA-like usernames", () => {
    expect(looksLikeQaUsername("qa_alice")).toBe(true);
    expect(looksLikeQaUsername("test_bob")).toBe(true);
    expect(looksLikeQaUsername("e2e_carol")).toBe(true);
    expect(looksLikeQaUsername("senator_vale")).toBe(false);
  });

  it("human-never-NPC and reserve exclusion still hold", () => {
    expect(() =>
      assertHumanNeverBecomesNpc({ isNpc: false }, { isNpc: true }),
    ).toThrow(HumanBecomesNpcError);
    expect(maySimulateAsNpc({ isNpc: true, activityStatus: "reserve" })).toBe(false);
    expect(isEligibleForElectionOrAppointment({ isNpc: true, activityStatus: "reserve" })).toBe(
      false,
    );
    expect(isEligibleForElectionOrAppointment({ isNpc: true, activityStatus: "active" })).toBe(
      true,
    );
  });

  it("production-init source never imports QA fixtures", () => {
    const src = readFileSync(resolve(here, "production-init.ts"), "utf8");
    expect(src).not.toMatch(/qa-fixtures/);
    expect(src).not.toMatch(/QA_FIXTURE/);
    expect(src).not.toMatch(/visual-qa/);
    for (const fix of QA_POLITICIAN_FIXTURES) {
      expect(src).not.toContain(fix.canonSeedId);
    }
  });
});

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("production init integrity (Postgres)", () => {
  const db = createDb(url!);

  beforeAll(async () => {
    await db.execute(sql`select 1`);
  });

  it("init twice is idempotent / no-op safe", async () => {
    const first = await runProductionInit(db, { log: () => undefined });
    const second = await runProductionInit(db, { log: () => undefined });

    if (first.reason === "qa_fixtures_present") {
      // Shared QA/dev DB — second call must still be a no-op refusal
      expect(second.reason).toBe("qa_fixtures_present");
      expect(second.skipped).toBe(true);
      return;
    }

    expect(await isWorldInitialized(db)).toBe(true);
    expect(second.skipped).toBe(true);
    expect(second.reason).toBe("already_initialized");

    if (!first.skipped) {
      expect(first.seed?.politiciansTotal).toBe(WORLD_CONFIG.population.softActiveTarget);
    }
  });

  it("refuses to production-init over QA fixtures; clean world has none", async () => {
    const polluted = await hasQaFixturePoliticians(db);
    const result = await runProductionInit(db, { log: () => undefined });

    if (polluted && !(await isWorldInitialized(db))) {
      expect(result.reason).toBe("qa_fixtures_present");
      return;
    }

    const rows = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
    const meta = readWorldMeta(rows[0]?.metadata);
    if (meta.initSource === "production-init") {
      expect(await hasQaFixturePoliticians(db)).toBe(false);
      const allAccounts = await db.select({ username: accounts.username }).from(accounts);
      expect(allAccounts.filter((a) => looksLikeQaUsername(a.username))).toEqual([]);
      const check = await assertProductionWorldIntegrity(db);
      expect(check.ok).toBe(true);
    }
  });

  it("population soft target and human-never-NPC hold after clean prod init", async () => {
    await runProductionInit(db, { log: () => undefined });
    const inspection = await inspectPopulation(db);

    expect(inspection.softActiveTarget).toBe(530);
    expect(inspection.humansInReserve).toBe(0);

    const bad = await db.execute(sql`
      select id from politicians where is_npc = false and activity_status = 'reserve' limit 1
    `);
    expect(bad).toEqual([]);

    const rows = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
    const meta = readWorldMeta(rows[0]?.metadata);
    if (meta.initSource === "production-init" && !(await hasQaFixturePoliticians(db))) {
      expect(Math.abs(inspection.countedTowardTarget - 530)).toBeLessThanOrEqual(5);
      expect(maySimulateAsNpc({ isNpc: false, activityStatus: "active" })).toBe(false);
    }
  });
});
