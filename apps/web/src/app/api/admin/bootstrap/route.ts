import { NextResponse } from "next/server";
import { grantAdminRole } from "@lorsain/db/services/admin";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { adminFail } from "@/lib/admin-api";

/** One-time claim: the signed-in username must match ADMIN_BOOTSTRAP_USERNAME. */
export async function POST() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const result = await grantAdminRole(getDb(), {
      id: account.id,
      username: account.username,
      role: account.role,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return adminFail(err);
  }
}
