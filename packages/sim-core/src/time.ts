import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { addDays } from "./calendar";

/**
 * Time domains (do not conflate):
 * - realWorld: wall-clock UTC for deadlines, messaging, vote windows
 * - processing: hourly worker claims while world is running (Phase 6.3)
 * - simulation: in-game calendar advanced at monthly boundaries (24 active hours)
 * - institutional: scheduled real-world windows (campaign, votes) independent of tick fire
 * - actionReplenishment: granted on monthly boundary (not each hourly processing tick)
 * - communication: real-time, never gated on tick
 * - electionProcessing: deterministic batch, usually after a deadline, may run in worker
 */

export type TimeDomain =
  | "real_world"
  | "simulation"
  | "institutional_deadline"
  | "action_replenishment"
  | "communication"
  | "election_processing";

/**
 * Advance the in-game ISO date by N *calendar months*.
 * Name retained for compatibility — callers that mean "processing ticks" must not use this
 * for hourly steps; use monthly-boundary advances only.
 */
export function advanceGameDateByTicks(isoDate: string, ticks = 1): string {
  const months = ticks * WORLD_CONFIG.calendar.monthsPerBoundary;
  return addMonths(isoDate, months);
}

/** Advance the in-game ISO date by N in-game months (explicit). */
export function advanceGameDateByMonths(isoDate: string, months = 1): string {
  return addMonths(isoDate, months);
}

export function addMonths(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) throw new Error(`Invalid game date: ${isoDate}`);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  dt.setUTCMonth(dt.getUTCMonth() + months);
  return dt.toISOString().slice(0, 10);
}

export function ticksUntilGameDate(fromIso: string, toIso: string): number {
  const [fy, fm] = fromIso.split("-").map(Number);
  const [ty, tm] = toIso.split("-").map(Number);
  if (!fy || !fm || !ty || !tm) return 0;
  const months = (ty - fy) * 12 + (tm - fm);
  return Math.max(0, Math.ceil(months / WORLD_CONFIG.calendar.monthsPerBoundary));
}

export function realMsUntil(deadlineIso: string, now = new Date()): number {
  return new Date(deadlineIso).getTime() - now.getTime();
}

export function isInstitutionalWindowOpen(
  opensAtIso: string,
  closesAtIso: string,
  now = new Date(),
): boolean {
  const t = now.getTime();
  return t >= new Date(opensAtIso).getTime() && t < new Date(closesAtIso).getTime();
}

/** Campaign window length in real milliseconds from world config. */
export function campaignWindowMs(): number {
  return WORLD_CONFIG.institutions.campaignWindowRealDays * 86_400_000;
}

export function openVoteWindowMs(): number {
  return WORLD_CONFIG.institutions.openVoteWindowRealHours * 3_600_000;
}

export function standardActionsPerTick(): number {
  return WORLD_CONFIG.actions.standardActionsPerTick;
}

export function presidentialTermTicks(): number {
  return WORLD_CONFIG.simulation.ticksPerPresidentialTerm;
}

/** Assembly term in ticks. Canon: 4 years × 12 months/tick = 48 ticks ≈ 48 real days. */
export function assemblyTermTicks(): number {
  return WORLD_CONFIG.simulation.ticksPerAssemblyTerm;
}

/** Schedule helpers for institutional deadlines anchored in real time. */
export function addRealDaysIso(from = new Date(), days: number): string {
  return new Date(from.getTime() + days * 86_400_000).toISOString();
}

export function addRealHoursIso(from = new Date(), hours: number): string {
  return new Date(from.getTime() + hours * 3_600_000).toISOString();
}

/** Fairness note for UI / design docs — not enforced automatically. */
export function timezoneFairnessNote(): string {
  const camp = WORLD_CONFIG.institutions.campaignWindowRealDays;
  const voteH = WORLD_CONFIG.institutions.openVoteWindowRealHours;
  const hoursPerMonth = WORLD_CONFIG.calendar.activeRealHoursPerMonth;
  return (
    `Under ${hoursPerMonth}h active ≈ 1 in-game month, a ${camp}-day ` +
    `real campaign spans ${camp} in-game months (~${Math.round((camp / presidentialTermTicks()) * 100)}% of a ` +
    `${presidentialTermTicks()}-month term). Open vote windows of ${voteH}h real are independent of processing ticks ` +
    `so players across timezones can submit without being online at a single UTC hour.`
  );
}

/** Legacy daily UTC schedule helper — prefer interval stepping for hourly processing. */
export function nextScheduledTickAfter(from = new Date()): Date {
  const [hh, mm] = WORLD_CONFIG.tick.scheduledAtUtc.split(":").map(Number);
  const next = new Date(from);
  next.setUTCHours(hh ?? 0, mm ?? 0, 0, 0);
  if (next.getTime() <= from.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next;
}

/**
 * Canon: President assumes office on January 20 following the election result month.
 * If the election occurs on/after January 20 of year Y, assumption is January 20 of Y+1.
 * Otherwise assumption is January 20 of year Y (same calendar year).
 */
export function nextPresidentialAssumption(electionIsoDate: string): string {
  const [y, m, d] = electionIsoDate.split("-").map(Number);
  if (!y || !m || !d) throw new Error(`Invalid election date: ${electionIsoDate}`);
  const month = WORLD_CONFIG.institutions.presidentialAssumptionMonth;
  const day = WORLD_CONFIG.institutions.presidentialAssumptionDay;
  const assumeSameYear = m < month || (m === month && d < day);
  const year = assumeSameYear ? y : y + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export { addDays };
