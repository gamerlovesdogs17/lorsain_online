import { describe, expect, it } from "vitest";
import { resolveAllowanceWhilePaused } from "./action-allowance-pause";

describe("resolveAllowanceWhilePaused", () => {
  it("returns current-tick row when present even if paused", () => {
    const row = { tickIndex: 3, granted: 5, spent: 1 };
    expect(
      resolveAllowanceWhilePaused({
        paused: true,
        currentTick: 3,
        currentTickRow: row,
        latestPriorRow: { tickIndex: 2, granted: 5, spent: 5 },
      }),
    ).toEqual({ action: "use", row });
  });

  it("reuses prior allowance while paused instead of granting", () => {
    const prior = { tickIndex: 2, granted: 5, spent: 2 };
    expect(
      resolveAllowanceWhilePaused({
        paused: true,
        currentTick: 2,
        currentTickRow: null,
        latestPriorRow: prior,
      }),
    ).toEqual({ action: "use", row: prior });
  });

  it("grants on current tick when running and no row exists", () => {
    expect(
      resolveAllowanceWhilePaused({
        paused: false,
        currentTick: 4,
        currentTickRow: null,
        latestPriorRow: { tickIndex: 3, granted: 5, spent: 0 },
      }),
    ).toEqual({ action: "grant_current" });
  });

  it("grants once for first-time politician while paused", () => {
    expect(
      resolveAllowanceWhilePaused({
        paused: true,
        currentTick: 0,
        currentTickRow: null,
        latestPriorRow: null,
      }),
    ).toEqual({ action: "grant_current" });
  });
});
