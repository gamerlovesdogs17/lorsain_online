import { NextResponse } from "next/server";
import { eq } from "@lorsain/db/drizzle";
import { AdminDeniedError, requireAdmin, type AdminActor } from "@lorsain/db/services/admin";
import { accounts } from "@lorsain/db/schema";
import { getCurrentAccount } from "./auth-session";
import { rejectIfSuspended } from "./account-gates";
import { getDb } from "./db";
import { verifyPassword } from "./password";

export async function requireAdminRequest(): Promise<
  { ok: true; actor: AdminActor } | { ok: false; response: NextResponse }
> {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const suspended = rejectIfSuspended(account);
  if (suspended) return { ok: false, response: suspended };
  try {
    requireAdmin(account);
  } catch (err) {
    const status = err instanceof AdminDeniedError ? err.status : 403;
    const message = err instanceof AdminDeniedError ? err.message : "Forbidden";
    return { ok: false, response: NextResponse.json({ error: message }, { status }) };
  }
  return {
    ok: true,
    actor: { id: account.id, username: account.username, role: account.role },
  };
}

/** Password re-auth for destructive admin ops (invite revoke, etc.). */
export async function requireAdminPasswordConfirm(
  actor: AdminActor,
  password: string | undefined,
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  if (!password || password.length < 1) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Password confirmation required for this action" },
        { status: 400 },
      ),
    };
  }
  const rows = await getDb()
    .select({ passwordHash: accounts.passwordHash })
    .from(accounts)
    .where(eq(accounts.id, actor.id))
    .limit(1);
  const hash = rows[0]?.passwordHash;
  if (!hash || !(await verifyPassword(hash, password))) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Password confirmation failed" }, { status: 401 }),
    };
  }
  return { ok: true };
}

export function adminFail(err: unknown): NextResponse {
  if (err instanceof AdminDeniedError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error("admin action failed", err);
  return NextResponse.json({ error: "Admin action failed" }, { status: 500 });
}
