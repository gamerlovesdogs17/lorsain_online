/**
 * Concurrent pause/resume smoke against PostgreSQL when DATABASE_URL is set.
 * Skips cleanly in CI without a database.
 */
import { describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("world timing concurrency", () => {
  it("pause is idempotent under concurrent callers", async () => {
    const { createDb } = await import("../index");
    const {
      pauseWorld,
      resumeWorld,
      getWorldTiming,
    } = await import("./world-timing-authoritative");

    const db = createDb(url!);
    const actor = { id: "00000000-0000-4000-8000-000000000001", role: "owner" as const };

    // Ensure running first (best-effort).
    try {
      await resumeWorld(db, actor, { reason: "concurrency-test-reset" });
    } catch {
      /* world may already be running or actor id not in accounts — proceed */
    }

    const results = await Promise.allSettled([
      pauseWorld(db, actor, { reason: "concurrency-a" }),
      pauseWorld(db, actor, { reason: "concurrency-b" }),
      pauseWorld(db, actor, { reason: "concurrency-c" }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    expect(fulfilled.length).toBeGreaterThan(0);
    const timing = await getWorldTiming(db);
    expect(timing.paused).toBe(true);
    expect(typeof timing.deadlineFreeze).toBe("object");
  }, 30_000);
});
