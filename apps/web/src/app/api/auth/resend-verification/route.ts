import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth-session";
import { issueEmailVerification } from "@/lib/email/verification";

export async function POST() {
  try {
    const account = await getCurrentAccount();
    if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (account.emailVerified) {
      return NextResponse.json({ ok: true, alreadyVerified: true });
    }
    await issueEmailVerification(account.id, account.email, account.username);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Resend failed";
    const status = /rate limit|wait/i.test(msg) ? 429 : 503;
    return NextResponse.json({ error: msg }, { status });
  }
}
