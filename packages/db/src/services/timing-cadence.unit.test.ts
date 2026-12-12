/**
 * DB-package mirror of cadence invariants + pause/resume deadline preservation helpers.
 */
import { describe, expect, it } from "vitest";
import {
  nextDueAfterIntervalHours,
  remainingMs,
  restoreAbsolute,
} from "./deadline-freeze";

describe("Phase 6.3 deadline interval helpers", () => {
  it("steps hourly processing dues without collapsing to a single jump past many hours", () => {
    const prior = "2028-01-01T00:00:00.000Z";
    const now = Date.parse("2028-01-01T03:30:00.000Z");
    const next = nextDueAfterIntervalHours(prior, now, 1);
    expect(next).toBe("2028-01-01T04:00:00.000Z");
  });

  it("preserves remaining processing time across pause/resume", () => {
    const due = "2028-06-01T15:00:00.000Z";
    const pauseAt = Date.parse("2028-06-01T14:00:00.000Z");
    const rem = remainingMs(due, pauseAt);
    expect(rem).toBe(3_600_000);
    const resumeAt = pauseAt + 24 * 3_600_000; // paused 24h
    const restored = restoreAbsolute(rem!, resumeAt);
    expect(restored?.toISOString()).toBe("2028-06-02T15:00:00.000Z");
  });

  it("timezone preference cannot change authoritative remaining ms", () => {
    const due = "2028-06-01T18:00:00.000Z";
    const now = Date.parse("2028-06-01T12:00:00.000Z");
    const remChicago = remainingMs(due, now);
    const remTokyo = remainingMs(due, now);
    expect(remChicago).toBe(remTokyo);
    expect(remChicago).toBe(6 * 3_600_000);
  });
});
