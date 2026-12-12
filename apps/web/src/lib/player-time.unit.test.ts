import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLAYER_TIMEZONE,
  formatExactLocal,
  formatPlayerDateTime,
  formatPlayerDeadline,
  normalizePlayerTimezone,
} from "./player-time";

describe("player-time", () => {
  it("defaults invalid zones to America/Chicago", () => {
    expect(normalizePlayerTimezone(undefined)).toBe(DEFAULT_PLAYER_TIMEZONE);
    expect(normalizePlayerTimezone("Not/AZone")).toBe(DEFAULT_PLAYER_TIMEZONE);
  });

  it("shows pause / awaiting labels instead of countdowns", () => {
    const future = new Date(Date.now() + 3_600_000);
    expect(formatPlayerDeadline(future, { worldPaused: true })).toBe("World paused");
    expect(formatPlayerDateTime(future, { awaitingLaunch: true })).toBe("Awaiting simulation start");
  });

  it("formats relative future hours without UTC abbreviations", () => {
    const now = new Date("2026-06-15T12:00:00Z");
    const in3h = new Date(now.getTime() + 3 * 3_600_000);
    expect(formatPlayerDeadline(in3h, { now, verb: "Voting closes" })).toBe("Voting closes in 3 hours");
    const exact = formatExactLocal(in3h, "America/Chicago");
    expect(exact).not.toMatch(/UTC/);
    expect(exact).toMatch(/2026|June|PM|AM/);
  });
});
