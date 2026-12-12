import { NextResponse } from "next/server";
import { ModerationError, executeAccountDeletion } from "@lorsain/db/services/moderation";
import { destroySession, getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";

/** Confirmed account deletion  -  retires human character(s); never NPC-converts. */
export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { confirmUsername?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const result = await executeAccountDeletion(getDb(), {
      accountId: account.id,
      confirmUsername: String(body.confirmUsername ?? ""),
    });
    await destroySession().catch(() => null);
    return NextResponse.json({ ...result, ok: true });
  } catch (err) {
    if (err instanceof ModerationError) {
      const status = err.code === "not_found" ? 404 : err.code === "conflict" ? 409 : 400;
      return NextResponse.json({ error: err.message }, { status });
    }
    throw err;
  }
}
