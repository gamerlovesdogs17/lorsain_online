import { NextResponse } from "next/server";
import { ModerationError, submitAppeal } from "@lorsain/db/services/moderation";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { reason?: string; reportId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const appeal = await submitAppeal(getDb(), {
      accountId: account.id,
      reason: String(body.reason ?? ""),
      reportId: body.reportId,
    });
    return NextResponse.json({ ok: true, appeal }, { status: 201 });
  } catch (err) {
    if (err instanceof ModerationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
