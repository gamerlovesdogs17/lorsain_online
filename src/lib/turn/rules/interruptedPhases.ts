/**
 * Which turn steps may be skipped when a process death left them mid-flight.
 *
 * Fail closed: a step counts as money-moving unless it is on this list, so a
 * new step is never resumable by default. Add a step only when skipping its
 * remaining work for one turn moves no money or holdings and the next turn
 * repairs or continues it.
 */
export const SAFE_WHEN_INTERRUPTED: Readonly<Record<string, string>> = {
  financialSuspectScan: "read-only scan that writes findings",
  activityLogging: "writes the activity feed only",
  auditAnomalyScan: "read-only scan that writes findings",
  suspiciousDetection: "read-only scan that writes findings",
  gameHealthSnapshot: "health snapshot, rebuilt next turn",
  ledgerPreForexSnapshot: "ledger snapshot, no balances change",
  ledgerBalanceSnapshot: "ledger snapshot, no balances change",
  ledgerReconcile: "reports drift, no balances change",
  metricHistory: "history rows only",
  interestRateSnapshot: "history rows only",
  partyHistorySnapshot: "history rows only",
  careerPostSync: "career history rows only; the next turn catches up",
  researchTelemetry: "telemetry only",
  portfolioSnapshot: "snapshot rows only",
  corpPortfolioSnapshot: "snapshot rows only",
  stockExchangeSnapshot: "snapshot rows only",
  investorRankingSnapshot: "ranking snapshot, rebuilt next turn",
  wealthListSnapshot: "ranking snapshot, rebuilt next turn",
  moneySupplySnapshot: "snapshot of money supply, no balances change",
  turnoutDecay: "decays a turnout counter; next turn continues it",
  regDriftDecay: "decays a registration drift counter; next turn continues it",
  pressureDecay: "decays a pressure counter; next turn continues it",
  priorityRegionDecay: "decays a priority counter; next turn continues it",
  supportDecay: "decays a support counter; next turn continues it",
  bucketApprovalDecay: "decays an approval counter; next turn continues it",
  metricDecay: "decays a metric toward baseline; next turn continues it",
  investorConfidenceDecay: "decays a confidence counter; next turn continues it",
};

/**
 * Steps proven safe to RERUN after a process death from turn resilience stage 2:
 * each applies its writes behind a per-turn guard or receipt, so running it again
 * for the same turn changes nothing already applied. At stage 2 an interrupted
 * step on this list is rerun on resume instead of held. Set
 * AHD_TURN_RESILIENCE_STAGE=2 on a sim sandbox world to enable the stage; the
 * Living World horizon script sets it for every run. New steps are never on this
 * list by default.
 */
export const RERUN_SAFE_STAGE = 2;

/** Whether a turn running at this resilience stage uses the stamped, rerun-safe write paths. */
export function rerunSafeAt(stage: number | undefined): boolean {
  return (stage ?? 0) >= RERUN_SAFE_STAGE;
}

export const RERUN_SAFE_WHEN_INTERRUPTED: Readonly<Record<string, string>> = {
  approvalSnapshot:
    "country snapshots commit atomically with per-turn receipts; retries do not repeat damping or exhaustion",
  treasuryTurn:
    "accrual is one guarded claim per budget and turn, coupon payouts replay by receipt; killed at every write and rerun it matches an uninterrupted turn",
  savingsInterestTurn:
    "per-account accrual stamped with the turn in the same update, the quarterly credit is one receipted transaction; killed at every write and rerun the balances match an uninterrupted turn (forex path; diagnostic ledger rows and counters can come up short, never doubled)",
  pensionTurn:
    "employer debits carry a per-agreement per-turn stamp, each charge, benefit payment and fund investment is stamped on the scheme, fund-side writes finish forward behind per-turn witnesses; killed at every write and rerun it matches an uninterrupted turn (ledger rows can come up short, never doubled)",
  frontierRaces:
    "whole phase runs inside one Mongo transaction with guarded winner and licence claims; a crash rolls it back or a replay cannot award twice",
  justiceActionReset:
    "one conditional update stamps lastJusticeActionAccrualTurn with the increment, so replay is a no-op",
  demographicEffects:
    "state demographic writes and the era checkpoint each settle through withTurnValueSettlement, which stores the receipt in the same transaction; replay returns the stored result",
  leadershipPartyEligibility:
    "vacancy reconciliation checks the holder's current party and opens a leadership race only when none is active, so replay leaves the same vacancies and race",
  countryElections:
    "each transactional family commits with a per-turn settlement receipt, so completed families skip on replay and a killed family rolls back",
  internationalOrganizations:
    "each resolver step commits with a per-turn settlement receipt and dues and tribute settle per organization behind turn receipts, so replay continues unfinished work without duplicate money or records",
  nppStanceDrift:
    "each NPP update is stamped with lastStanceDriftTurn and filtered on its prior stance, so a replay drifts only NPPs not yet stamped for the turn",
  regionalBudgetProcessing:
    "each regional budget upsert carries the turn stamp and a replay skips regions already stamped for the turn, so value bases and deficit counters move once",
  deRegionalBudgetProcessing:
    "each Land budget upsert carries the turn stamp and a replay skips regions already stamped for the turn, so deficit counters move once",
  jpRegionalBudgetProcessing:
    "each prefecture budget upsert carries the turn stamp and a replay skips regions already stamped for the turn, so deficit counters move once",
  cnRegionalBudgetProcessing:
    "each one-party budget upsert carries the turn stamp and a replay skips regions already stamped for the turn, so deficit counters move once",
  ruRegionalBudgetProcessing:
    "each region budget upsert carries the turn stamp and a replay skips regions already stamped for the turn, so deficit counters move once",
};

export function isRerunSafeWhenInterrupted(phase: string): boolean {
  return Object.prototype.hasOwnProperty.call(RERUN_SAFE_WHEN_INTERRUPTED, phase);
}

export function isSafeWhenInterrupted(phase: string): boolean {
  return Object.prototype.hasOwnProperty.call(SAFE_WHEN_INTERRUPTED, phase);
}

export type InterruptedClassification = {
  /** Interrupted steps that may be skipped. */
  safe: string[];
  /** Interrupted steps that may have moved money or holdings (everything not on the list). */
  moneyMoving: string[];
};

export function classifyInterruptedPhases(
  interrupted: Iterable<string>
): InterruptedClassification {
  const safe: string[] = [];
  const moneyMoving: string[] = [];
  for (const phase of interrupted) (isSafeWhenInterrupted(phase) ? safe : moneyMoving).push(phase);
  return { safe: safe.sort(), moneyMoving: moneyMoving.sort() };
}
