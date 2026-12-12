/**
 * Central Phase 2 playtesting world configuration.
 * Provisional stakeholder defaults (2026-12-11)  -  not irreversible.
 * Do not hardcode these ratios in feature code; import from here.
 */

export const WORLD_CONFIG = {
  /**
   * Real-world scheduled simulation tick cadence.
   *
   * Phase 6.2 verification: kept at 24h/tick so that 1 tick = 1 in-game month and
   * ~1 real day ≈ 1 in-game month (presidential term ≈ 60 real days). A 1h tick
   * would require either fractional monthsPerTick or a 24-tick month accumulator —
   * not applied here to avoid changing established term lengths without a dedicated
   * stakeholder timing change order.
   */
  tick: {
    /** One scheduled simulation tick per real day (authoritative playtesting default). */
    realIntervalHours: 24,
    /** Cron-style wall clock for production ticks (UTC). Dev may override. */
    scheduledAtUtc: "00:00",
    /** Development may accelerate or manually trigger ticks. */
    allowManualTrigger: true,
    allowAcceleratedInterval: true,
  },

  /**
   * Simulation calendar mapping.
   * 1 real day (1 tick) → 1 in-game month.
   *
   * Under this mapping:
   *   Presidential term (ART_III  -  5 years): 5 × 12 = 60 ticks ≈ 60 real days.
   *   Assembly term (canon  -  4 years):        4 × 12 = 48 ticks ≈ 48 real days.
   *
   * Note: an earlier version of this file incorrectly used presidentialTermYears: 4.
   * Corrected 2026-12-11 per independent review (PHASE2_INDEPENDENT_REVIEW.md DEF-001).
   */
  simulation: {
    monthsPerTick: 1,
    /** Canon: Terena Constitution ART_III  -  5-year presidential term. */
    presidentialTermYears: 5,
    /** Derived: 5 × 12 = 60 ticks ≈ 60 real days per presidential term. */
    get ticksPerPresidentialTerm() {
      return this.presidentialTermYears * 12;
    },
    /**
     * Assembly term  -  canon: 4 years.
     * 4 × 12 = 48 ticks ≈ 48 real days. Distinct from presidential term.
     * Assembly elections and presidential elections are on separate cycles.
     */
    assemblyTermYears: 4 as const,
    get ticksPerAssemblyTerm() {
      return this.assemblyTermYears * 12;
    },
  },

  /**
   * Action replenishment  -  separate from institutional deadlines.
   * Initial MVP: five standard political actions per tick for active politicians.
   * Office-scaled economies remain playtest-tunable later (OD-012).
   */
  actions: {
    standardActionsPerTick: 5,
    bankUnusedActions: false,
    /** Varying action costs may be introduced; default unit cost is 1. */
    defaultActionCost: 1,
  },

  /**
   * Institutional windows measured in real time (not forced onto the daily tick).
   * Evaluated against timezone fairness under the 48-day term mapping.
   */
  institutions: {
    /** Canon: National Assembly authorized membership. */
    assemblySeats: 420 as const,
    /** Canon: STV constituencies. */
    constituencyCount: 48 as const,
    /**
     * Campaign window in real days. Under 1-day=1-month mapping, 7 real days =
     * 7 in-game months (~15% of a 48-month term)  -  meaningful but tight for
     * global timezones. Prefer ≥5 real days; voting windows stay multi-hour.
     */
    campaignWindowRealDays: 7,
    /** Filing / nomination open before campaign start (real days). */
    filingWindowRealDays: 3,
    /**
     * Assembly vote / ballot submission windows stay real-time clocks so
     * players across timezones can participate without waiting for tick fire.
     */
    openVoteWindowRealHours: 36,
    electionResultsPublishDelayRealHours: 1,
    /**
     * Canon: President formally assumes office on January 20 following election
     * (CR-008). In-game month index 1 = January under scenario calendar.
     */
    presidentialAssumptionMonth: 1 as const,
    presidentialAssumptionDay: 20 as const,
    /** Maximum consecutive elected presidential terms (Phase 3). */
    presidentialTermLimit: 2 as const,
  },

  /**
   * Player communication is real-time and independent of the simulation tick.
   */
  communication: {
    mode: "realtime" as const,
    /** No aggressive background polling; prefer on-demand + optional SSE later. */
    maxListPageSize: 30,
    maxMessageBodyChars: 4000,
    maxStatementBodyChars: 2000,
    maxThreadParticipants: 20,
    allowFileAttachments: false,
    /** Client may refresh with `since=` no faster than this; never full-inbox poll. */
    incrementalMinIntervalMs: 60_000,
  },

  /** Presence / privacy defaults (Phase 2 communications). */
  presence: {
    defaultShowOnline: false,
    allowAppearOffline: true,
  },

  /**
   * Phase 4  -  active political-figure population (humans + on-stage NPCs).
   * Soft target ≈ 530. Humans joining move one eligible NPC to **reserve**
   * (not delete). Permanent leave restores a reserve NPC who does **not**
   * inherit identity or office. Institutional continuity beats the number.
   *
   * `activityStatus` is independent of `isNpc`:
   *   - active    -  counted toward the soft target; participates
   *   - inactive  -  human temporary absence; **no** population change; never impersonated
   *   - reserve   -  NPC parked off-stage (not deleted)
   *   - retired   -  permanently off the active roster
   *
   * Human-created politicians (`isNpc = false`) MUST NEVER become NPC-controlled.
   */
  population: {
    softActiveTarget: 530,
    /** Real days of inactivity before a notice is due. Logout does not change population. */
    inactivityNoticeRealDays: 7,
    /** Real days of inactivity before permanent retirement is eligible. */
    inactivityRetirementRealDays: 30,
  },

  /**
   * Official currency of Terena. Macro fiscal indicators (GDP, debt, budget)
   * are stored as billions of marks; household/per-capita figures as marks.
   * Invented for the online rebuild — the single-player sim used generic
   * "currency units" only.
   */
  currency: {
    code: "TMK",
    name: "mark",
    plural: "marks",
    formalName: "Terena mark",
  },
} as const;

export type WorldConfig = typeof WORLD_CONFIG;

/** Unit string for macro aggregates stored as billions of marks. */
export const CURRENCY_MACRO_UNIT = "billion marks";

/** Unit string for per-capita / household figures stored as marks. */
export const CURRENCY_UNIT = "marks";

/**
 * Format a macro value stored as billions of marks.
 * ≥1000 billion → trillion scale (e.g. 1120 → "1.12 trillion marks").
 */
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

/** Format an amount already denominated in marks (not billions). */
export function formatMarks(amount: number): string {
  if (!Number.isFinite(amount)) return "Not available";
  const plural = WORLD_CONFIG.currency.plural;
  return `${Math.round(amount).toLocaleString("en-GB")} ${plural}`;
}

/** Human-readable summary for UI / docs. */
export function describeTimeMapping(): string {
  const presidentTicks = WORLD_CONFIG.simulation.ticksPerPresidentialTerm;
  const assemblyTicks = WORLD_CONFIG.simulation.ticksPerAssemblyTerm;
  return (
    `1 simulation tick / ${WORLD_CONFIG.tick.realIntervalHours}h real · ` +
    `${WORLD_CONFIG.simulation.monthsPerTick} in-game month(s) per tick · ` +
    `presidential term ${WORLD_CONFIG.simulation.presidentialTermYears} years ≈ ${presidentTicks} real days · ` +
    `assembly term ${WORLD_CONFIG.simulation.assemblyTermYears} years ≈ ${assemblyTicks} real days`
  );
}
