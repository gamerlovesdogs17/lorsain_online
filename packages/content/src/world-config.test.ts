import { describe, expect, it } from "vitest";
import { WORLD_CONFIG, describeTimeMapping } from "./world-config";

describe("WORLD_CONFIG provisional defaults", () => {
  it("keeps communication realtime and independent of ticks", () => {
    expect(WORLD_CONFIG.communication.mode).toBe("realtime");
    expect(WORLD_CONFIG.communication.maxThreadParticipants).toBe(20);
    expect(WORLD_CONFIG.communication.allowFileAttachments).toBe(false);
    expect(WORLD_CONFIG.communication.incrementalMinIntervalMs).toBeGreaterThanOrEqual(60_000);
  });

  it("uses a 7-day campaign window under the fast term mapping", () => {
    // 7/48 ≈ 15% of a presidential term  -  short but multi-timezone viable
    expect(WORLD_CONFIG.institutions.campaignWindowRealDays).toBe(7);
    expect(WORLD_CONFIG.institutions.openVoteWindowRealHours).toBeGreaterThanOrEqual(24);
  });

  it("anchors presidential assumption on January 20 with a two-term limit", () => {
    expect(WORLD_CONFIG.institutions.presidentialAssumptionMonth).toBe(1);
    expect(WORLD_CONFIG.institutions.presidentialAssumptionDay).toBe(20);
    expect(WORLD_CONFIG.institutions.presidentialTermLimit).toBe(2);
  });

  it("locks 420 Assembly seats and 48 constituencies (CR-009)", () => {
    expect(WORLD_CONFIG.institutions.assemblySeats).toBe(420);
    expect(WORLD_CONFIG.institutions.constituencyCount).toBe(48);
  });

  it("locks distinct presidential and Assembly terms (CR-002 / CR-010)", () => {
    expect(WORLD_CONFIG.simulation.presidentialTermYears).toBe(5);
    expect(WORLD_CONFIG.simulation.ticksPerPresidentialTerm).toBe(60);
    expect(WORLD_CONFIG.simulation.assemblyTermYears).toBe(4);
    expect(WORLD_CONFIG.simulation.ticksPerAssemblyTerm).toBe(48);
    expect(WORLD_CONFIG.simulation.assemblyTermYears * 12).toBe(48);
  });

  it("keeps a soft active-figure target of 530 with inactivity windows", () => {
    expect(WORLD_CONFIG.population.softActiveTarget).toBe(530);
    expect(WORLD_CONFIG.population.inactivityRetirementRealDays).toBe(30);
    expect(WORLD_CONFIG.population.inactivityNoticeRealDays).toBe(7);
  });

  it("describes the mapping for operators", () => {
    expect(describeTimeMapping()).toMatch(/48 real days/);
    expect(describeTimeMapping()).toMatch(/60 real days/);
    expect(describeTimeMapping()).toMatch(/Processing every 1h/);
  });

  it("separates hourly processing from monthly calendar progression", () => {
    expect(WORLD_CONFIG.processing.realIntervalHours).toBe(1);
    expect(WORLD_CONFIG.processing.ticksPerMonth).toBe(24);
    expect(WORLD_CONFIG.calendar.activeRealHoursPerMonth).toBe(24);
    expect(WORLD_CONFIG.simulation.monthsPerPresidentialTerm).toBe(60);
  });

  it("defines the Terena mark and formats macro debt in trillions", async () => {
    const { formatMarksFromBillions, formatMarks, CURRENCY_MACRO_UNIT, CURRENCY_UNIT } =
      await import("./world-config");
    expect(WORLD_CONFIG.currency.plural).toBe("marks");
    expect(WORLD_CONFIG.currency.formalName).toBe("Terena mark");
    expect(CURRENCY_MACRO_UNIT).toBe("billion marks");
    expect(CURRENCY_UNIT).toBe("marks");
    expect(formatMarksFromBillions(1120)).toBe("1.12 trillion marks");
    expect(formatMarksFromBillions(1840)).toBe("1.84 trillion marks");
    expect(formatMarksFromBillions(620)).toBe("620 billion marks");
    expect(formatMarksFromBillions(-12.5)).toBe("-12.5 billion marks");
    expect(formatMarks(42_500)).toBe("42,500 marks");
  });
});
