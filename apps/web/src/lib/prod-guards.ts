/**
 * Production startup / request guards  -  refuse unsafe development bypasses.
 */

export function assertProductionSafeEnv(): void {
  if (process.env.NODE_ENV !== "production") return;

  const fatal: string[] = [];
  if (process.env.AUTH_DEV_AUTO_VERIFY === "true") {
    fatal.push("AUTH_DEV_AUTO_VERIFY must not be enabled in production");
  }
  if (process.env.DEV_FAST_ELECTIONS === "true") {
    fatal.push("DEV_FAST_ELECTIONS must not be enabled in production");
  }
  if (process.env.ALLOW_ACCELERATED_TICKS === "true") {
    fatal.push("ALLOW_ACCELERATED_TICKS must not be enabled in production");
  }
  if (process.env.ALLOW_PLAYER_ELECTION_CREATE === "true") {
    fatal.push("ALLOW_PLAYER_ELECTION_CREATE must not be enabled in production");
  }
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    fatal.push("SESSION_SECRET must be set (≥32 chars) in production");
  }
  if (!process.env.DATABASE_URL) {
    fatal.push("DATABASE_URL required in production");
  }
  const authMode = (process.env.AUTH_MODE ?? "invite").toLowerCase();
  if (authMode !== "invite" && authMode !== "email") {
    fatal.push(`AUTH_MODE invalid for production: ${authMode}`);
  }
  if (fatal.length) {
    for (const msg of fatal) console.error(`[prod-guards] ${msg}`);
    throw new Error(`Unsafe production environment: ${fatal.join("; ")}`);
  }
}

/** True when the process is production and invite-only is required. */
export function isInviteOnlyProduction(): boolean {
  return process.env.NODE_ENV === "production" && (process.env.AUTH_MODE ?? "invite") === "invite";
}
