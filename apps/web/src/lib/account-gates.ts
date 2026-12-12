import { NextResponse } from "next/server";
import { getCurrentAccount, type SessionAccount } from "./auth-session";

/** Gameplay mutations blocked while suspended; appeals/settings/logout remain allowed. */
export function rejectIfSuspended(account: SessionAccount): NextResponse | null {
  if (!account.suspendedUntil) return null;
  const until = Date.parse(account.suspendedUntil);
  if (Number.isNaN(until) || until <= Date.now()) return null;
  return NextResponse.json(
    {
      error: "Account temporarily suspended",
      suspendedUntil: account.suspendedUntil,
      appealPath: "/appeals",
    },
    { status: 403 },
  );
}

export function isAccountSuspended(account: SessionAccount): boolean {
  if (!account.suspendedUntil) return false;
  const until = Date.parse(account.suspendedUntil);
  return !Number.isNaN(until) && until > Date.now();
}

/**
 * Auth gate for authenticated APIs.
 * Banned accounts never reach here (getCurrentAccount returns null).
 * Suspended accounts are blocked unless allowSuspended is set (appeals/settings).
 */
export async function requireApiAccount(opts?: {
  allowSuspended?: boolean;
}): Promise<{ ok: true; account: SessionAccount } | { ok: false; response: NextResponse }> {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (!opts?.allowSuspended) {
    const suspended = rejectIfSuspended(account);
    if (suspended) return { ok: false, response: suspended };
  }
  return { ok: true, account };
}
