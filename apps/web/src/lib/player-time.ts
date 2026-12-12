/**
 * Player-facing real-world time presentation.
 * Authoritative storage remains UTC; timezone only affects display.
 * Default: America/Chicago (CST/CDT).
 */

export const DEFAULT_PLAYER_TIMEZONE = "America/Chicago";

/** Common IANA zones for the settings picker (searchable client-side). */
export const PLAYER_TIMEZONE_OPTIONS: { id: string; label: string }[] = [
  { id: "America/Chicago", label: "Central Time (Chicago)" },
  { id: "America/New_York", label: "Eastern Time (New York)" },
  { id: "America/Denver", label: "Mountain Time (Denver)" },
  { id: "America/Los_Angeles", label: "Pacific Time (Los Angeles)" },
  { id: "America/Phoenix", label: "Arizona (no DST)" },
  { id: "America/Toronto", label: "Eastern Time (Toronto)" },
  { id: "America/Vancouver", label: "Pacific Time (Vancouver)" },
  { id: "America/Sao_Paulo", label: "Brasília Time" },
  { id: "Europe/London", label: "London" },
  { id: "Europe/Dublin", label: "Dublin" },
  { id: "Europe/Paris", label: "Paris / Berlin / Madrid" },
  { id: "Europe/Warsaw", label: "Warsaw" },
  { id: "Europe/Moscow", label: "Moscow" },
  { id: "Asia/Dubai", label: "Dubai" },
  { id: "Asia/Kolkata", label: "India (Kolkata)" },
  { id: "Asia/Singapore", label: "Singapore" },
  { id: "Asia/Tokyo", label: "Tokyo" },
  { id: "Asia/Shanghai", label: "China (Shanghai)" },
  { id: "Australia/Sydney", label: "Sydney" },
  { id: "Pacific/Auckland", label: "Auckland" },
  { id: "UTC", label: "UTC" },
];

export function normalizePlayerTimezone(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return DEFAULT_PLAYER_TIMEZONE;
  const id = raw.trim();
  try {
    // Throws RangeError for invalid IANA ids in modern engines
    new Intl.DateTimeFormat("en-US", { timeZone: id }).format(new Date());
    return id;
  } catch {
    return DEFAULT_PLAYER_TIMEZONE;
  }
}

function asDate(value: Date | string | number | null | undefined): Date | null {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export type PlayerTimeContext = {
  timeZone?: string;
  /** When true, prefer pause/awaiting-start copy over countdowns. */
  worldPaused?: boolean;
  awaitingLaunch?: boolean;
  now?: Date;
};

/** Exact localized stamp for tooltips / secondary detail (no TZ abbreviation clutter). */
export function formatExactLocal(
  value: Date | string | number | null | undefined,
  timeZone: string = DEFAULT_PLAYER_TIMEZONE,
): string {
  const d = asDate(value);
  if (!d) return "—";
  const tz = normalizePlayerTimezone(timeZone);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

/**
 * Primary player-facing presentation:
 * "December 15 at 12:30 PM", "Tomorrow at 3:00 PM", "In 4 hours", etc.
 */
export function formatPlayerDateTime(
  value: Date | string | number | null | undefined,
  ctx: PlayerTimeContext = {},
): string {
  const d = asDate(value);
  if (!d) return "—";
  if (ctx.awaitingLaunch) return "Awaiting simulation start";
  if (ctx.worldPaused) return "World paused";

  const tz = normalizePlayerTimezone(ctx.timeZone);
  const now = ctx.now ?? new Date();
  const ms = d.getTime() - now.getTime();
  const abs = Math.abs(ms);

  // Relative future within ~2 days
  if (ms > 0 && abs < 48 * 3_600_000) {
    if (abs < 90 * 60_000) {
      const m = Math.max(1, Math.round(abs / 60_000));
      return m < 60 ? `In ${m} minute${m === 1 ? "" : "s"}` : "In 1 hour";
    }
    const hours = Math.round(abs / 3_600_000);
    if (hours < 36) return `In ${hours} hour${hours === 1 ? "" : "s"}`;
  }
  if (ms < 0 && abs < 48 * 3_600_000) {
    const hours = Math.round(abs / 3_600_000);
    if (hours < 1) return "Just now";
    if (hours < 36) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }

  const dayFmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });
  const todayKey = dayFmt.format(now);
  const targetKey = dayFmt.format(d);
  const tomorrow = new Date(now.getTime() + 86_400_000);
  const yesterday = new Date(now.getTime() - 86_400_000);
  const timePart = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);

  if (targetKey === todayKey) return `Today at ${timePart}`;
  if (targetKey === dayFmt.format(tomorrow)) return `Tomorrow at ${timePart}`;
  if (targetKey === dayFmt.format(yesterday)) return `Yesterday at ${timePart}`;

  if (ms > 0 && abs < 7 * 86_400_000) {
    const days = Math.round(abs / 86_400_000);
    return `In ${days} day${days === 1 ? "" : "s"}`;
  }

  const datePart = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    month: "long",
    day: "numeric",
  }).format(d);
  return `${datePart} at ${timePart}`;
}

/** Deadline-oriented copy: "Voting closes in 3 hours" / pause labels. */
export function formatPlayerDeadline(
  value: Date | string | number | null | undefined,
  ctx: PlayerTimeContext & { verb?: string } = {},
): string {
  const d = asDate(value);
  if (!d) return "—";
  if (ctx.awaitingLaunch) return "Awaiting simulation start";
  if (ctx.worldPaused) return "World paused";

  const now = ctx.now ?? new Date();
  const ms = d.getTime() - now.getTime();
  const verb = ctx.verb ?? "Closes";
  if (ms <= 0) return `${verb} — closed`;

  const hours = Math.floor(ms / 3_600_000);
  if (hours < 1) {
    const m = Math.max(1, Math.round(ms / 60_000));
    return `${verb} in ${m} minute${m === 1 ? "" : "s"}`;
  }
  if (hours < 48) return `${verb} in ${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.floor(hours / 24);
  return `${verb} in ${days} day${days === 1 ? "" : "s"}`;
}
