import { describe, expect, it } from "vitest";
import {
  assemblyTermRealDays,
  isMonthBoundaryProcessingTick,
  monthsElapsedForActiveHours,
  processingTickIndexFromMonthIndex,
  processingTicksEligibleForActiveHours,
  presidentialTermRealDays,
  projectActiveCadence,
} from "./timing-cadence";
import { WORLD_CONFIG } from "@lorsain/content/world-config";

describe("Phase 6.3 timing cadence", () => {
  it("keeps hourly processing and 24h months", () => {
    expect(WORLD_CONFIG.processing.realIntervalHours).toBe(1);
    expect(WORLD_CONFIG.processing.ticksPerMonth).toBe(24);
    expect(WORLD_CONFIG.calendar.activeRealHoursPerMonth).toBe(24);
  });

  it("1 active hour → one processing tick eligible, no month", () => {
    expect(processingTicksEligibleForActiveHours(1)).toBe(1);
    expect(monthsElapsedForActiveHours(1)).toBe(0);
    expect(projectActiveCadence(1).monthsAdvanced).toBe(0);
  });

  it("23 active hours → no full month", () => {
    expect(processingTicksEligibleForActiveHours(23)).toBe(23);
    expect(monthsElapsedForActiveHours(23)).toBe(0);
  });

  it("24 active hours → exactly one month", () => {
    expect(processingTicksEligibleForActiveHours(24)).toBe(24);
    expect(monthsElapsedForActiveHours(24)).toBe(1);
    expect(projectActiveCadence(24).yearsAdvanced).toBe(0);
  });

  it("48 active hours → exactly two months", () => {
    expect(monthsElapsedForActiveHours(48)).toBe(2);
    expect(processingTicksEligibleForActiveHours(48)).toBe(48);
  });

  it("12 active real days → exactly one in-game year", () => {
    expect(monthsElapsedForActiveHours(12 * 24)).toBe(12);
    expect(projectActiveCadence(12 * 24).yearsAdvanced).toBe(1);
  });

  it("paused 24h (0 active) advances nothing", () => {
    expect(projectActiveCadence(0).processingTicks).toBe(0);
    expect(projectActiveCadence(0).monthsAdvanced).toBe(0);
  });

  it("month boundaries land on multiples of ticksPerMonth", () => {
    expect(isMonthBoundaryProcessingTick(0)).toBe(false);
    expect(isMonthBoundaryProcessingTick(23)).toBe(false);
    expect(isMonthBoundaryProcessingTick(24)).toBe(true);
    expect(isMonthBoundaryProcessingTick(48)).toBe(true);
  });

  it("bootstraps processing index from legacy month index without replaying months", () => {
    expect(processingTickIndexFromMonthIndex(5)).toBe(120);
    expect(isMonthBoundaryProcessingTick(120)).toBe(true);
    expect(isMonthBoundaryProcessingTick(121)).toBe(false);
  });

  it("preserves political term real-day lengths", () => {
    expect(presidentialTermRealDays()).toBe(60);
    expect(assemblyTermRealDays()).toBe(48);
  });

  it("does not treat mid-month processing as a monthly action reset boundary", () => {
    // 23 hourly ticks into a month — not a boundary; allowances stay on month index.
    for (let i = 1; i < 24; i++) {
      expect(isMonthBoundaryProcessingTick(i)).toBe(false);
    }
  });
});
