import { describe, expect, it } from "vitest";
import {
  freezeMapFromRows,
  nextTickDuePlus24h,
  remainingMs,
  restoreAbsolute,
  MS_PER_DAY,
} from "./deadline-freeze";

describe("deadline-freeze", () => {
  const now = Date.parse("2028-06-01T12:00:00.000Z");

  it("computes remaining ms floored at zero", () => {
    expect(remainingMs("2028-06-01T18:00:00.000Z", now)).toBe(6 * 3600_000);
    expect(remainingMs("2028-06-01T06:00:00.000Z", now)).toBe(0);
    expect(remainingMs(null, now)).toBeNull();
  });

  it("restores absolute timestamps from remaining ms", () => {
    expect(restoreAbsolute(3600_000, now)?.toISOString()).toBe("2028-06-01T13:00:00.000Z");
  });

  it("advances tick due by 24h without midnight snap", () => {
    const due = nextTickDuePlus24h("2028-06-01T15:30:00.000Z", now);
    expect(due).toBe("2028-06-02T15:30:00.000Z");
  });

  it("skips forward in 24h steps when prior due is stale", () => {
    const due = nextTickDuePlus24h("2028-05-30T15:30:00.000Z", now);
    expect(new Date(due).getTime()).toBeGreaterThan(now);
    expect((new Date(due).getTime() - Date.parse("2028-05-30T15:30:00.000Z")) % MS_PER_DAY).toBe(0);
  });

  it("builds freeze map from rows", () => {
    const map = freezeMapFromRows(
      [
        { key: "tick:next", at: "2028-06-01T18:00:00.000Z" },
        { key: "election:e1:votingClosesAt", at: "2028-06-02T12:00:00.000Z" },
        { key: "skip", at: null },
      ],
      now,
    );
    expect(map["tick:next"]).toBe(6 * 3600_000);
    expect(map["election:e1:votingClosesAt"]).toBe(MS_PER_DAY);
    expect(map.skip).toBeUndefined();
  });
});
