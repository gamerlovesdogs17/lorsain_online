import { NextResponse } from "next/server";
import { eq } from "@lorsain/db/drizzle";
import { LoginSchema } from "@lorsain/types";
import { accounts } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { createSession } from "@/lib/auth-session";
import { loginDeniedReason } from "@/lib/auth/login-policy";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  }

  const email = parsed.data.email.trim().toLowerCase();

  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(accounts)
      .where(eq(accounts.email, email))
      .limit(1);
    const account = rows[0];

    if (loginDeniedReason(account ?? null)) {
      // Same response for missing/banned  -  avoid account enumeration.
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const ok = await verifyPassword(account.passwordHash, parsed.data.password);
    if (!ok) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    await db
      .update(accounts)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(accounts.id, account.id));

    await createSession(account.id, {
      userAgent: request.headers.get("user-agent") ?? undefined,
    });

    return NextResponse.json({
      account: {
        id: account.id,
        username: account.username,
        email: account.email,
        emailVerified: account.emailVerified,
        role: account.role,
      },
    });
  } catch (err) {
    console.error("login failed", err);
    return NextResponse.json({ error: "Login unavailable" }, { status: 503 });
  }
}
