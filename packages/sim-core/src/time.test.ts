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
  it("maps one calendar month step to one in-game month", () => {
    // advanceGameDateByTicks advances calendar months (monthly boundaries), not hourly processing ticks.
    expect(advanceGameDateByTicks("2028-01-01", 1)).toBe("2028-02-01");
    expect(advanceGameDateByTicks("2028-01-15", 12)).toBe("2029-01-15");
  });

  it("presidential term is 60 in-game months under canonical defaults (5-year term, ART_III)", () => {
    // Canon: Terena Constitution ART_III mandates a 5-year presidential term.
    // 5 years × 12 months = 60 in-game months ≈ 60 active real days (24h active / month).
    // Processing is hourly; calendar months advance every 24 processing ticks.
    expect(WORLD_CONFIG.simulation.presidentialTermYears).toBe(5);
    expect(presidentialTermTicks()).toBe(60);
    expect(WORLD_CONFIG.calendar.monthsPerBoundary).toBe(1);
    expect(WORLD_CONFIG.processing.realIntervalHours).toBe(1);
    expect(WORLD_CONFIG.processing.ticksPerMonth).toBe(24);
    expect(WORLD_CONFIG.tick.realIntervalHours).toBe(1);
  });

  it("assembly term is 48 in-game months (4-year canon term, distinct from presidential)", () => {
    expect(WORLD_CONFIG.simulation.assemblyTermYears).toBe(4);
    expect(WORLD_CONFIG.simulation.ticksPerAssemblyTerm).toBe(48);
  });

  it("grants five standard actions per month (monthly boundary) by default", () => {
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

describe("scheduled daily tick (DEF-001)", () => {
  it("nextScheduledTickAfter advances to the next UTC schedule without advancing every poll", async () => {
    const { nextScheduledTickAfter } = await import("./time");
    const justAfter = new Date(Date.UTC(2026, 0, 1, 0, 0, 1));
    const next = nextScheduledTickAfter(justAfter);
    expect(next.toISOString()).toBe("2026-01-02T00:00:00.000Z");

    const before = new Date(Date.UTC(2026, 0, 1, 23, 0, 0));
    const sameDay = nextScheduledTickAfter(before);
    expect(sameDay.toISOString()).toBe("2026-01-02T00:00:00.000Z");
  });
});
