import { NextResponse } from "next/server";
import { AdminDeniedError, requireAdmin, type AdminActor } from "@lorsain/db/services/admin";
import { getCurrentAccount } from "./auth-session";

export async function requireAdminRequest(): Promise<
  { ok: true; actor: AdminActor } | { ok: false; response: NextResponse }
> {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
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

export function adminFail(err: unknown): NextResponse {
  if (err instanceof AdminDeniedError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error("admin action failed", err);
  return NextResponse.json({ error: "Admin action failed" }, { status: 500 });
}
