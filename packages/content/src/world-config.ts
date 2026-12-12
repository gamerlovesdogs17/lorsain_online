/**
 * Central playtesting world configuration.
 * Provisional stakeholder defaults — not irreversible.
 * Do not hardcode these ratios in feature code; import from here.
 *
 * Phase 6.3 timing model:
 * - Processing tick: every 1 active real-world hour
 * - In-game month: every 24 active real-world hours (24 processing ticks)
 * - Political terms remain measured in in-game years/months (not processing ticks)
 */

export const WORLD_CONFIG = {
  /**
   * Hourly processing cadence (worker claim interval while the world is running).
   * Distinct from in-game calendar progression.
   */
  processing: {
    /** One processing tick per active real-world hour. */
    realIntervalHours: 1,
    /** Processing ticks that accumulate into one in-game month. */
    ticksPerMonth: 24,
    /** Development may accelerate or manually trigger ticks. */
    allowManualTrigger: true,
    allowAcceleratedInterval: true,
  },

  /**
   * In-game calendar progression measured in *active* real time
   * (paused duration does not count).
   */
  calendar: {
    /** Active real hours required to advance one in-game month. */
    activeRealHoursPerMonth: 24,
    /** In-game months advanced at each monthly boundary. */
    monthsPerBoundary: 1,
  },

  /**
   * @deprecated Prefer `processing` + `calendar`. Kept for compatibility readers.
   * `realIntervalHours` here mirrors processing interval (hourly).
   */
  tick: {
    realIntervalHours: 1,
    /** Legacy daily wall-clock hint (UTC). Hourly processing uses interval stepping. */
    scheduledAtUtc: "00:00",
    allowManualTrigger: true,
    allowAcceleratedInterval: true,
  },

  /**
   * Simulation calendar mapping and political terms.
   * Terms are in in-game years; real duration ≈ years × 12 months × 1 real day/month.
   */
  simulation: {
    /**
     * @deprecated Calendar months no longer advance on every processing tick.
     * Use `calendar.monthsPerBoundary` at monthly boundaries only.
     */
    monthsPerTick: 1,
    /** Canon: Terena Constitution ART_III — 5-year presidential term. */
    presidentialTermYears: 5,
    /**
     * In-game months per presidential term (5 × 12 = 60).
     * Real duration ≈ 60 active real days under the 24h/month mapping.
     */
    get ticksPerPresidentialTerm() {
      return this.presidentialTermYears * 12;
    },
    get monthsPerPresidentialTerm() {
      return this.presidentialTermYears * 12;
    },
    /** Assembly term — canon: 4 years → 48 in-game months ≈ 48 active real days. */
    assemblyTermYears: 4 as const,
    get ticksPerAssemblyTerm() {
      return this.assemblyTermYears * 12;
    },
    get monthsPerAssemblyTerm() {
      return this.assemblyTermYears * 12;
    },
  },

  /**
   * Action replenishment — once per in-game month (monthly boundary), not per hourly tick.
   */
  actions: {
    standardActionsPerTick: 5,
    bankUnusedActions: false,
    defaultActionCost: 1,
  },

  institutions: {
    assemblySeats: 420 as const,
    constituencyCount: 48 as const,
    /**
     * Campaign window in real days. Under 1 active day = 1 in-game month,
     * 7 real days = 7 in-game months (~15% of a 48-month assembly term).
     */
    campaignWindowRealDays: 7,
    filingWindowRealDays: 3,
    openVoteWindowRealHours: 36,
    electionResultsPublishDelayRealHours: 1,
    presidentialAssumptionMonth: 1 as const,
    presidentialAssumptionDay: 20 as const,
    presidentialTermLimit: 2 as const,
  },

  communication: {
    mode: "realtime" as const,
    maxListPageSize: 30,
    maxMessageBodyChars: 4000,
    maxStatementBodyChars: 2000,
    maxThreadParticipants: 20,
    allowFileAttachments: false,
    incrementalMinIntervalMs: 60_000,
  },

  presence: {
    defaultShowOnline: false,
    allowAppearOffline: true,
  },

  population: {
    softActiveTarget: 530,
    inactivityNoticeRealDays: 7,
    inactivityRetirementRealDays: 30,
  },

  currency: {
    code: "TMK",
    name: "mark",
    plural: "marks",
    formalName: "Terena mark",
  },
} as const;

export type WorldConfig = typeof WORLD_CONFIG;

export const CURRENCY_MACRO_UNIT = "billion marks";
export const CURRENCY_UNIT = "marks";

export function formatMarksFromBillions(billions: number): string {
  if (!Number.isFinite(billions)) return "Not available";
  const plural = WORLD_CONFIG.currency.plural;
  const abs = Math.abs(billions);
  const sign = billions < 0 ? "-" : "";
  if (abs >= 1000) {
    const trillions = abs / 1000;
    const formatted = trillions >= 10 ? trillions.toFixed(1) : trillions.toFixed(2);
    return `${sign}${formatted} trillion ${plural}`;
  }
  const formatted = abs >= 100 ? abs.toFixed(0) : abs.toFixed(1);
  return `${sign}${formatted} billion ${plural}`;
}

export function formatMarks(amount: number): string {
  if (!Number.isFinite(amount)) return "Not available";
  const plural = WORLD_CONFIG.currency.plural;
  return `${Math.round(amount).toLocaleString("en-GB")} ${plural}`;
}

/** Human-readable summary for UI / docs. */
export function describeTimeMapping(): string {
  const presidentMonths = WORLD_CONFIG.simulation.monthsPerPresidentialTerm;
  const assemblyMonths = WORLD_CONFIG.simulation.monthsPerAssemblyTerm;
  const hoursPerMonth = WORLD_CONFIG.calendar.activeRealHoursPerMonth;
  const realDaysPresident = (presidentMonths * hoursPerMonth) / 24;
  const realDaysAssembly = (assemblyMonths * hoursPerMonth) / 24;
  return (
    `Processing every ${WORLD_CONFIG.processing.realIntervalHours}h active · ` +
    `${WORLD_CONFIG.processing.ticksPerMonth} processing ticks / in-game month · ` +
    `${hoursPerMonth}h active ≈ 1 in-game month · ` +
    `presidential term ${WORLD_CONFIG.simulation.presidentialTermYears} years ≈ ${realDaysPresident} real days · ` +
    `assembly term ${WORLD_CONFIG.simulation.assemblyTermYears} years ≈ ${realDaysAssembly} real days`
  );
}
