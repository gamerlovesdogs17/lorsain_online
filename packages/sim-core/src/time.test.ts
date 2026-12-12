import { describe, expect, it } from "vitest";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import {
  advanceGameDateByTicks,
  addMonths,
  campaignWindowMs,
  presidentialTermTicks,
  standardActionsPerTick,
  timezoneFairnessNote,
  ticksUntilGameDate,
} from "./time";

describe("world time mapping", () => {
  it("maps one tick to one in-game month", () => {
    expect(advanceGameDateByTicks("2028-01-01", 1)).toBe("2028-02-01");
    expect(advanceGameDateByTicks("2028-01-15", 12)).toBe("2029-01-15");
  });

  it("presidential term is 48 ticks under provisional defaults", () => {
    expect(presidentialTermTicks()).toBe(48);
    expect(WORLD_CONFIG.simulation.monthsPerTick).toBe(1);
    expect(WORLD_CONFIG.tick.realIntervalHours).toBe(24);
  });

  it("grants five standard actions per tick by default", () => {
    expect(standardActionsPerTick()).toBe(5);
  });

  it("campaign window is multi-day real time (timezone-friendly)", () => {
    expect(WORLD_CONFIG.institutions.campaignWindowRealDays).toBeGreaterThanOrEqual(5);
    expect(campaignWindowMs()).toBe(7 * 86_400_000);
  });

  it("ticksUntilGameDate uses month mapping", () => {
    expect(ticksUntilGameDate("2028-01-01", "2028-05-01")).toBe(4);
  });

  it("addMonths handles year rollover", () => {
    expect(addMonths("2028-11-01", 3)).toBe("2029-02-01");
  });

  it("exposes a fairness note for designers", () => {
    expect(timezoneFairnessNote()).toMatch(/timezones/i);
  });
});
