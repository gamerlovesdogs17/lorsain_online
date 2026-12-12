/**
 * Concurrent pause/resume smoke against PostgreSQL when DATABASE_URL is set.
 * Skips cleanly in CI without a database.
 */
import { describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("world timing concurrency", () => {
  it("pause is idempotent under concurrent callers", async () => {
    const { createDb } = await import("../index");
    const { eq } = await import("drizzle-orm");
    const { worldState } = await import("../schema");
    const {
      pauseWorldAuthoritative,
      getWorldTiming,
    } = await import("./world-timing-authoritative");

    const db = createDb(url!);

    // Clear pause without requiring a real admin account (FK-safe).
    const [ws] = await db.select().from(worldState).limit(1);
    if (ws) {
      const meta = {
        ...((ws.metadata as Record<string, unknown> | null) ?? {}),
        paused: false,
        pausedAt: null,
        pauseReason: null,
        deadlineFreeze: {},
      };
      await db.update(worldState).set({ metadata: meta }).where(eq(worldState.id, ws.id));
    }

    const results = await Promise.allSettled([
      pauseWorldAuthoritative(db, { reason: "concurrency-a", actorAccountId: null }),
      pauseWorldAuthoritative(db, { reason: "concurrency-b", actorAccountId: null }),
      pauseWorldAuthoritative(db, { reason: "concurrency-c", actorAccountId: null }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    expect(fulfilled.length).toBeGreaterThan(0);
    const timing = await getWorldTiming(db);
    expect(timing.paused).toBe(true);
    expect(typeof timing.deadlineFreeze).toBe("object");
  }, 30_000);
});
