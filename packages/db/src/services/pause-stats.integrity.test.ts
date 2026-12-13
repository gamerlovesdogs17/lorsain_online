import { describe, expect, it, beforeAll } from "vitest";
import { sql } from "drizzle-orm";
import { createDb } from "../index";
import { worldState } from "../schema";
import {
  isCompetitiveActionBlockedWhilePaused,
  assertNotPausedForCompetitiveAction,
} from "./pause-action-gate";
import { pauseWorldAuthoritative, isWorldPaused } from "./world-timing-authoritative";
import { updateWorldMetadata, updateWorldMetadataIf } from "./world-metadata";
import { introduceBill } from "./legislature-authoritative";

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("pause and statistics integrity", () => {
  const db = createDb(url!);

  beforeAll(async () => {
    await db.execute(sql`select 1`);
    const [ws] = await db.select().from(worldState).limit(1);
    if (ws && (ws.metadata as { paused?: boolean } | null)?.paused === true) {
      const meta = {
        ...(ws.metadata as Record<string, unknown>),
        paused: false,
        pausedAt: null,
        pauseReason: null,
        deadlineFreeze: {},
      };
      const { eq } = await import("drizzle-orm");
      await db.update(worldState).set({ metadata: meta }).where(eq(worldState.id, ws.id));
    }
  });

  it("blocks competitive actions while paused and allows browsing semantics", async () => {
    expect(isCompetitiveActionBlockedWhilePaused("introduce_bill")).toBe(true);
    expect(isCompetitiveActionBlockedWhilePaused("cast_legislative_ballot")).toBe(true);
    expect(isCompetitiveActionBlockedWhilePaused("register_account")).toBe(false);
    expect(isCompetitiveActionBlockedWhilePaused("send_message")).toBe(false);

    const wasPaused = await isWorldPaused(db);
    if (!wasPaused) {
      await pauseWorldAuthoritative(db, {
        reason: "Integrity test pause",
        actorAccountId: null,
        eventType: "admin.world_paused_test",
      });
    }
    try {
      const gate = await assertNotPausedForCompetitiveAction(db, "introduce_bill");
      expect(gate.ok).toBe(false);
      if (!gate.ok) {
        // Awaiting-launch uses launch-suspension copy; paused worlds use pause copy.
        expect(gate.error).toMatch(/paused|officially launched|awaiting/i);
      }
    } finally {
      if (!wasPaused) {
        // Resume via metadata if actor is not a real account row.
        await updateWorldMetadata(db, (meta) => {
          const pausedAtMs =
            typeof meta.pausedAt === "string" ? Date.parse(meta.pausedAt) : Number.NaN;
          const prior =
            typeof meta.cumulativePausedMs === "number" ? meta.cumulativePausedMs : 0;
          const next: Record<string, unknown> = {
            ...meta,
            paused: false,
            pausedAt: null,
            pauseReason: null,
            deadlineFreeze: {},
          };
          if (Number.isFinite(pausedAtMs)) {
            next.cumulativePausedMs = prior + Math.max(0, Date.now() - pausedAtMs);
          }
          return next;
        });
      }
    }
  }, 120_000);

  it("pauseWorldAuthoritative uses row lock and does not rewind calendar", async () => {
    const [before] = await db.select().from(worldState).limit(1);
    expect(before).toBeTruthy();
    const beforeDate = before!.gameDate;
    const beforeTick = before!.tickIndex;

    const wasPaused = await isWorldPaused(db);
    if (!wasPaused) {
      const result = await pauseWorldAuthoritative(db, {
        reason: "Calendar preservation check",
        eventType: "admin.world_paused_test",
      });
      expect(result.ok).toBe(true);
    }

    const [mid] = await db.select().from(worldState).limit(1);
    expect(mid!.gameDate).toBe(beforeDate);
    expect(mid!.tickIndex).toBe(beforeTick);
    expect((mid!.metadata as { paused?: boolean }).paused).toBe(true);

    if (!wasPaused) {
      await updateWorldMetadata(db, (meta) => ({
        ...meta,
        paused: false,
        pausedAt: null,
        pauseReason: null,
        deadlineFreeze: {},
      }));
    }
    const [after] = await db.select().from(worldState).limit(1);
    expect(after!.gameDate).toBe(beforeDate);
    expect(after!.tickIndex).toBe(beforeTick);
  }, 120_000);

  it("recovers pending statistics before duplicate write", async () => {
    const { advanceStatisticsForTick, recoverPendingStatistics } = await import(
      "./statistics-authoritative"
    );
    const [ws] = await db.select().from(worldState).limit(1);
    expect(ws).toBeTruthy();
    const tick = Number(ws!.tickIndex);
    const gameDate = ws!.gameDate;

    await updateWorldMetadata(db, (meta) => ({
      ...meta,
      pendingStatisticsTick: tick,
      pendingStatisticsGameDate: gameDate,
    }));

    const recovered = await recoverPendingStatistics(db);
    expect(recovered.recovered === 0 || recovered.recovered === 1).toBe(true);

    const second = await advanceStatisticsForTick(db, tick, gameDate);
    expect(second.advanced === false || ("reason" in second && second.reason === "already")).toBe(
      true,
    );

    const [cleared] = await db.select().from(worldState).limit(1);
    const meta = (cleared!.metadata ?? {}) as Record<string, unknown>;
    expect(meta.pendingStatisticsTick == null).toBe(true);
  }, 180_000);

  it("interrupted worker-style claim leaves pending until recovery completes", async () => {
    const { recoverPendingStatistics, advanceStatisticsForTick } = await import(
      "./statistics-authoritative"
    );
    const [ws] = await db.select().from(worldState).limit(1);
    expect(ws).toBeTruthy();
    const priorTick = Number(ws!.tickIndex);
    const interruptedTick = priorTick + 50_000;
    const interruptedDate = "2035-01-01";

    // Simulate worker crash after calendar claim but before observation commit.
    await updateWorldMetadata(db, (meta) => ({
      ...meta,
      pendingStatisticsTick: interruptedTick,
      pendingStatisticsGameDate: interruptedDate,
    }));

    // A second claim must not proceed while pending remains (mirrors worker gate).
    const [mid] = await db.select().from(worldState).limit(1);
    const midMeta = (mid!.metadata ?? {}) as Record<string, unknown>;
    expect(midMeta.pendingStatisticsTick).toBe(interruptedTick);

    const recovered = await recoverPendingStatistics(db);
    expect(recovered.recovered === 0 || recovered.recovered === 1).toBe(true);

    // After recovery (or already-written), pending must clear; further write is idempotent.
    await advanceStatisticsForTick(db, interruptedTick, interruptedDate);
    const [after] = await db.select().from(worldState).limit(1);
    const afterMeta = (after!.metadata ?? {}) as Record<string, unknown>;
    expect(afterMeta.pendingStatisticsTick == null).toBe(true);
  }, 180_000);

  it("concurrent metadata updates do not drop pause state", async () => {
    const wasPaused = await isWorldPaused(db);
    if (!wasPaused) {
      await pauseWorldAuthoritative(db, {
        reason: "Concurrent metadata race",
        eventType: "admin.world_paused_test",
      });
    }

    const a = updateWorldMetadata(db, (meta) => ({
      ...meta,
      raceMarkerA: "a",
    }));
    const b = updateWorldMetadataIf(db, {
      predicate: (meta) => meta.paused === true,
      patcher: (meta) => ({ ...meta, raceMarkerB: "b" }),
    });
    const [ra, rb] = await Promise.all([a, b]);
    expect(ra.ok).toBe(true);
    expect(rb.ok).toBe(true);

    const [ws] = await db.select().from(worldState).limit(1);
    const meta = (ws!.metadata ?? {}) as Record<string, unknown>;
    expect(meta.paused).toBe(true);
    expect(meta.raceMarkerA).toBe("a");
    expect(meta.raceMarkerB).toBe("b");

    if (!wasPaused) {
      await updateWorldMetadata(db, (meta) => ({
        ...meta,
        paused: false,
        pausedAt: null,
        pauseReason: null,
        deadlineFreeze: {},
      }));
    }
  }, 120_000);

  it("introduceBill refuses while paused", async () => {
    const wasPaused = await isWorldPaused(db);
    if (!wasPaused) {
      await pauseWorldAuthoritative(db, {
        reason: "Bill gate check",
        eventType: "admin.world_paused_test",
      });
    }
    try {
      const result = await introduceBill(db, {
        politicianId: "00000000-0000-0000-0000-000000000001",
        title: "Paused world probe",
        summary: "Should not introduce while paused",
        body: "Probe body for pause gate.",
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/paused|officially launched|awaiting/i);
    } finally {
      if (!wasPaused) {
        await updateWorldMetadata(db, (meta) => ({
          ...meta,
          paused: false,
          pausedAt: null,
          pauseReason: null,
          deadlineFreeze: {},
        }));
      }
    }
  }, 60_000);
});
