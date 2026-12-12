import { NextResponse } from "next/server";
import { eq } from "@lorsain/db/drizzle";
import { RegisterSchema } from "@lorsain/types";
import { accounts } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { createSession } from "@/lib/auth-session";
import { isDevAutoVerifyEnabled, issueEmailVerification } from "@/lib/email/verification";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = RegisterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { username, email, password } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();

  // Hard guard: never auto-verify in production (flag is ignored even if set in .env)
  if (process.env.NODE_ENV === "production" && process.env.AUTH_DEV_AUTO_VERIFY === "true") {
    console.error(
      "AUTH_DEV_AUTO_VERIFY is set but ignored in production — email verification is required",
    );
  }

  try {
    const db = getDb();

    const existing = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.email, normalizedEmail))
      .limit(1);
    if (existing[0]) {
      return NextResponse.json({ error: "Email already registered" }, { status: 409 });
    }

    const byUser = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.username, username))
      .limit(1);
    if (byUser[0]) {
      return NextResponse.json({ error: "Username taken" }, { status: 409 });
    }

    const autoVerify = isDevAutoVerifyEnabled();
    const passwordHash = await hashPassword(password);
    const inserted = await db
      .insert(accounts)
      .values({
        username,
        email: normalizedEmail,
        passwordHash,
        emailVerified: autoVerify,
      })
      .returning({
        id: accounts.id,
        username: accounts.username,
        email: accounts.email,
        emailVerified: accounts.emailVerified,
      });

    const account = inserted[0];
    if (!account) {
      return NextResponse.json({ error: "Could not create account" }, { status: 500 });
    }

    if (!autoVerify) {
      try {
        await issueEmailVerification(account.id, account.email, account.username);
      } catch (err) {
        console.error("verification email failed", err);
        // Account exists; client can request resend
      }
    }

    await createSession(account.id, {
      userAgent: request.headers.get("user-agent") ?? undefined,
    });

    return NextResponse.json(
      {
        account: {
          id: account.id,
          username: account.username,
          email: account.email,
          emailVerified: account.emailVerified,
        },
        verificationRequired: !account.emailVerified,
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("register failed", err);
    return NextResponse.json({ error: "Registration unavailable" }, { status: 503 });
  }
}
