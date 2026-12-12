/**
 * Player-facing date, deadline, and status formatters.
 * Distinguish real-world timestamps from Terena in-game calendar labels.
 *
 * Prefer formatPlayerDateTime / formatPlayerDeadline from player-time.ts for UI.
 * These helpers remain for compatibility and default to America/Chicago presentation
 * without UTC abbreviations in normal player copy.
 */

import {
  DEFAULT_PLAYER_TIMEZONE,
  formatExactLocal,
  formatPlayerDateTime,
  formatPlayerDeadline,
  normalizePlayerTimezone,
} from "./player-time";

function asDate(value: Date | string | number | null | undefined): Date | null {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Real-world instant — readable local form (default Central Time). */
export function formatRealDateTime(
  value: Date | string | number | null | undefined,
  opts?: { timeZone?: string; worldPaused?: boolean; awaitingLaunch?: boolean },
): string {
  return formatPlayerDateTime(value, {
    timeZone: normalizePlayerTimezone(opts?.timeZone ?? DEFAULT_PLAYER_TIMEZONE),
    worldPaused: opts?.worldPaused,
    awaitingLaunch: opts?.awaitingLaunch,
  });
}

/** Real-world date only → "December 15, 2026" */
export function formatRealDate(
  value: Date | string | number | null | undefined,
  opts?: { timeZone?: string },
): string {
  const d = asDate(value);
  if (!d) return "—";
  const tz = normalizePlayerTimezone(opts?.timeZone ?? DEFAULT_PLAYER_TIMEZONE);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

/** Deadline with optional relative countdown; respects world pause / awaiting launch. */
export function formatRealDeadline(
  value: Date | string | number | null | undefined,
  opts?: {
    now?: Date;
    withCountdown?: boolean;
    timeZone?: string;
    worldPaused?: boolean;
    awaitingLaunch?: boolean;
    verb?: string;
  },
): string {
  if (opts?.awaitingLaunch) return "Awaiting simulation start";
  if (opts?.worldPaused) return "World paused";
  if (opts?.withCountdown) {
    return formatPlayerDeadline(value, {
      now: opts.now,
      timeZone: opts.timeZone,
      verb: opts.verb,
    });
  }
  return formatExactLocal(value, opts?.timeZone ?? DEFAULT_PLAYER_TIMEZONE);
}

const ELECTION_STAGES: Record<string, string> = {
  filing: "Filing",
  campaign: "Campaign",
  voting: "Voting",
  resolved: "Results",
  scheduled: "Scheduled",
  open: "Open",
  closed: "Closed",
};

export function formatElectionStage(raw: string | null | undefined): string {
  if (!raw) return "—";
  const key = raw.trim().toLowerCase();
  if (ELECTION_STAGES[key]) return ELECTION_STAGES[key];
  return raw
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const MEMBERSHIP_ROLES: Record<string, string> = {
  leader: "Party leader",
  deputy: "Deputy leader",
  whip: "Whip",
  spokesperson: "Spokesperson",
  member: "Member",
  chair: "Chair",
  secretary: "Secretary",
};

export function formatMembershipRole(raw: string | null | undefined): string {
  if (!raw) return "Member";
  const key = raw.trim().toLowerCase();
  if (MEMBERSHIP_ROLES[key]) return MEMBERSHIP_ROLES[key];
  return raw.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

const BILL_STATUSES: Record<string, string> = {
  drafting: "Drafting",
  introduced: "Introduced",
  in_committee: "In committee",
  floor: "On the floor",
  passed: "Passed",
  failed: "Failed",
  enacted: "Enacted",
  vetoed: "Vetoed",
  withdrawn: "Withdrawn",
  awaiting_signature: "Awaiting signature",
};

export function formatLegislativeStatus(raw: string | null | undefined): string {
  if (!raw) return "—";
  const key = raw.trim().toLowerCase();
  if (BILL_STATUSES[key]) return BILL_STATUSES[key];
  return raw.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Label a value as Terena in-game calendar (already humanized by formatGameDate). */
export function labelGameCalendar(gameDateLabel: string): string {
  return `In-game ${gameDateLabel}`;
}

/** Label a real-world operational deadline. */
export function labelRealWorldDeadline(formatted: string): string {
  return `Real-world deadline: ${formatted}`;
}
