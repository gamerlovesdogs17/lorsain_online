/**
 * Player-facing date, deadline, and status formatters.
 * Distinguish real-world timestamps from Terena in-game calendar labels.
 */

const REAL_TZ = "UTC";

function asDate(value: Date | string | number | null | undefined): Date | null {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Real-world instant → "15 Dec 2026, 18:29 UTC" */
export function formatRealDateTime(value: Date | string | number | null | undefined): string {
  const d = asDate(value);
  if (!d) return "—";
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone: REAL_TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: REAL_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return `${date}, ${time} ${REAL_TZ}`;
}

/** Real-world date only → "15 Dec 2026" */
export function formatRealDate(value: Date | string | number | null | undefined): string {
  const d = asDate(value);
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: REAL_TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

/** Deadline with optional relative countdown. */
export function formatRealDeadline(
  value: Date | string | number | null | undefined,
  opts?: { now?: Date; withCountdown?: boolean },
): string {
  const d = asDate(value);
  if (!d) return "—";
  const base = formatRealDateTime(d);
  if (!opts?.withCountdown) return base;
  const now = opts.now ?? new Date();
  const ms = d.getTime() - now.getTime();
  if (ms <= 0) return `${base} (closed)`;
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 48) {
    const m = Math.floor((ms % 3_600_000) / 60_000);
    return `${base} (${hours}h ${m}m remaining)`;
  }
  const days = Math.floor(hours / 24);
  return `${base} (${days}d remaining)`;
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
