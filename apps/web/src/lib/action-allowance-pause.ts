/**
 * Pure pause rules for political action allowances.
 * While paused: reuse the latest existing allowance; do not invent a new tick grant
 * unless the politician has never had one (so new players can still act).
 */
export type AllowanceRow = {
  tickIndex: number;
  granted: number;
  spent: number;
};

export function resolveAllowanceWhilePaused(opts: {
  paused: boolean;
  currentTick: number;
  currentTickRow: AllowanceRow | null;
  latestPriorRow: AllowanceRow | null;
}): { action: "use"; row: AllowanceRow } | { action: "grant_current" } {
  if (opts.currentTickRow) {
    return { action: "use", row: opts.currentTickRow };
  }
  if (opts.paused && opts.latestPriorRow) {
    return { action: "use", row: opts.latestPriorRow };
  }
  return { action: "grant_current" };
}
