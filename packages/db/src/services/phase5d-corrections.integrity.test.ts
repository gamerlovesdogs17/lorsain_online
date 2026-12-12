import { describe, expect, it, beforeAll } from "vitest";
import { sql, eq, and, isNull } from "drizzle-orm";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import {
  CONSTITUENCY_COUNT,
  CANON_CONSTITUENCIES,
  PROVINCE_COUNT,
} from "@lorsain/content/geography";
import { createDb } from "../index";
import {
  elections,
  electionWindows,
  politicians,
  worldState,
  assemblySeats,
  candidacies,
} from "../schema";
import { scheduleNationalAssemblyGeneralElection } from "./national-assembly-elections";
import { rebuildElectionElectorate } from "./electorate-rebuild";
import { updateWorldMetadata } from "./world-metadata";

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("Phase 5D corrections integrity", () => {
  const db = createDb(url!);

  beforeAll(async () => {
    await db.execute(sql`select 1`);
  });

  it("geography covers 21 units and 48 constituencies", () => {
    expect(CONSTITUENCY_COUNT).toBe(48);
    expect(PROVINCE_COUNT).toBe(21);
    expect(WORLD_CONFIG.institutions.constituencyCount).toBe(48);
    expect(CANON_CONSTITUENCIES).toHaveLength(48);
  });

  it("schedules exactly 48 races in an isolated national cycle and maps each constituency", async () => {
    const stamp = Date.now();
    const result = await scheduleNationalAssemblyGeneralElection(db, {
      titlePrefix: `Phase5D QA ${stamp}`,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.constituencyCount).toBe(48);
    expect(result.electionIds).toHaveLength(48);

    const cycleId = result.cycleId;
    expect(typeof cycleId).toBe("string");

    const rows = await db
      .select({
        id: elections.id,
        constituencyId: elections.constituencyId,
        resultSummary: elections.resultSummary,
        seats: electionWindows.seats,
      })
      .from(elections)
      .innerJoin(electionWindows, eq(elections.id, electionWindows.electionId));

    const inCycle = rows.filter((r) => {
      const summary =
        r.resultSummary && typeof r.resultSummary === "object"
          ? (r.resultSummary as Record<string, unknown>)
          : {};
      return summary.nationalCycleId === cycleId;
    });

    expect(inCycle).toHaveLength(48);
    const constIds = new Set(inCycle.map((r) => r.constituencyId).filter(Boolean));
    expect(constIds.size).toBe(48);
    for (const c of CANON_CONSTITUENCIES) {
      expect(constIds.has(c.id)).toBe(true);
    }
  });

  it("applies bounded relocation penalty only when politician penalty matches constituency", async () => {
    const pol = await db.select({ id: politicians.id }).from(politicians).limit(1);
    if (!pol[0]) return;

    const constituencyId = CANON_CONSTITUENCIES[0]!.id;
    await db
      .update(politicians)
      .set({
        relocationPenalty: { constituencyId, strength: 0.12, appliedAt: new Date().toISOString() },
        updatedAt: new Date(),
      })
      .where(eq(politicians.id, pol[0].id));

    const open = await db
      .select({ id: elections.id, constituencyId: elections.constituencyId })
      .from(elections)
      .where(and(eq(elections.constituencyId, constituencyId), isNull(elections.resolvedAt)))
      .limit(1);

    if (!open[0]) {
      // Clean up penalty even if no open race
      await db
        .update(politicians)
        .set({ relocationPenalty: null, updatedAt: new Date() })
        .where(eq(politicians.id, pol[0].id));
      return;
    }

    // Ensure politician is a candidate so rebuild includes them
    const existing = await db
      .select({ id: candidacies.id })
      .from(candidacies)
      .where(and(eq(candidacies.electionId, open[0].id), eq(candidacies.politicianId, pol[0].id)))
      .limit(1);
    if (!existing[0]) {
      await db.insert(candidacies).values({
        electionId: open[0].id,
        politicianId: pol[0].id,
      });
    }

    const rebuilt = await rebuildElectionElectorate(db, open[0].id);
    expect(rebuilt.ok).toBe(true);
    if (rebuilt.ok) {
      expect(String(rebuilt.model)).toContain("relocation_penalty");
    }

    await db
      .update(politicians)
      .set({ relocationPenalty: null, updatedAt: new Date() })
      .where(eq(politicians.id, pol[0].id));
  });

  it("world metadata merge preserves unrelated keys (registration / UX flags)", async () => {
    const before = await db.select().from(worldState).limit(1);
    const prev = (before[0]?.metadata ?? {}) as Record<string, unknown>;
    const marker = `phase5d_${Date.now()}`;
    await updateWorldMetadata(db, (meta) => ({
      ...meta,
      _phase5dProbe: marker,
      relocationPenaltyEnabled: false,
    }));
    const after = await db.select().from(worldState).limit(1);
    const meta = (after[0]?.metadata ?? {}) as Record<string, unknown>;
    expect(meta._phase5dProbe).toBe(marker);
    expect(meta.relocationPenaltyEnabled).toBe(false);
    // Preserve prior keys that we did not overwrite
    for (const key of Object.keys(prev)) {
      if (key === "_phase5dProbe" || key === "relocationPenaltyEnabled") continue;
      expect(meta[key]).toEqual(prev[key]);
    }
  });

  it("assembly seat occupancy records remain queryable (office preservation context)", async () => {
    const seats = await db.select({ id: assemblySeats.id }).from(assemblySeats).limit(5);
    expect(seats.length).toBeGreaterThan(0);
  });
});
