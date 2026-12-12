import { describe, expect, it, beforeAll } from "vitest";
import { sql } from "drizzle-orm";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { createDb } from "../index";
import { elections, electionWindows } from "../schema";
import { eq } from "drizzle-orm";
import { scheduleNationalAssemblyGeneralElection } from "./national-assembly-elections";

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("national Assembly general election", () => {
  const db = createDb(url!);

  beforeAll(async () => {
    await db.execute(sql`select 1`);
  });

  it("schedules all 48 constituencies in one cycle with shared windows", async () => {
    const result = await scheduleNationalAssemblyGeneralElection(db, {
      titlePrefix: `Integrity NAGE ${Date.now()}`,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.constituencyCount).toBe(WORLD_CONFIG.institutions.constituencyCount);
    expect(result.electionIds).toHaveLength(48);

    const sample = await db
      .select()
      .from(electionWindows)
      .where(eq(electionWindows.electionId, result.electionIds[0]!))
      .limit(1);
    expect(sample[0]?.seats).toBeGreaterThanOrEqual(1);

    const types = await db
      .select({ id: elections.id })
      .from(elections)
      .where(eq(elections.electionType, "assembly_stv_constituency"));
    expect(types.length).toBeGreaterThanOrEqual(48);
  });
});
