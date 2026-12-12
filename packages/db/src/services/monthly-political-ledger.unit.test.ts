import { describe, expect, it } from "vitest";
import { politicalCalendarActive } from "./monthly-political-ledger";

describe("politicalCalendarActive", () => {
  it("blocks awaiting launch even when paused is false/absent", () => {
    expect(politicalCalendarActive({})).toBe(false);
    expect(politicalCalendarActive({ paused: false })).toBe(false);
    expect(politicalCalendarActive({ paused: false, officialStartedAt: null })).toBe(false);
  });

  it("allows progression only after official start while unpaused", () => {
    expect(
      politicalCalendarActive({ officialStartedAt: "2026-01-01T00:00:00.000Z", paused: false }),
    ).toBe(true);
  });

  it("blocks when paused after launch", () => {
    expect(
      politicalCalendarActive({ officialStartedAt: "2026-01-01T00:00:00.000Z", paused: true }),
    ).toBe(false);
  });
});
