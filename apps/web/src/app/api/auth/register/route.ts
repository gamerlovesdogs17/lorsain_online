import { NextResponse } from "next/server";
import { eq } from "@lorsain/db/drizzle";
import { RegisterSchema } from "@lorsain/types";
import { accounts } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { createSession } from "@/lib/auth-session";
import { isDevAutoVerifyEnabled, issueEmailVerification } from "@/lib/email/verification";
import {
  activateAccountWithoutEmail,
  consumeInvite,
  getAuthMode,
  isInviteOnlyMode,
} from "@/lib/auth/invite-mode";
import { z } from "zod";

const InviteRegisterSchema = RegisterSchema.extend({
  inviteToken: z.string().min(16).max(200),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const authMode = getAuthMode();
  const inviteMode = isInviteOnlyMode();
  const parsed = inviteMode
    ? InviteRegisterSchema.safeParse(body)
    : RegisterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: inviteMode
          ? "Invite token and account details required"
          : "Validation failed",
        issues: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const { username, email, password } = parsed.data;
  const inviteToken =
    "inviteToken" in parsed.data ? (parsed.data as { inviteToken?: string }).inviteToken : undefined;
  const normalizedEmail = email.trim().toLowerCase();

  // Hard guard: never auto-verify via AUTH_DEV_AUTO_VERIFY in production
  if (process.env.NODE_ENV === "production" && process.env.AUTH_DEV_AUTO_VERIFY === "true") {
    console.error(
      "AUTH_DEV_AUTO_VERIFY is set but ignored in production — use invite mode or email verification",
    );
  }

  try {
    const db = getDb();

    if (inviteMode) {
      if (!inviteToken) {
        return NextResponse.json({ error: "Invite token required" }, { status: 400 });
      }
      const consumed = await consumeInvite(db, inviteToken);
      if (!consumed.ok) {
        return NextResponse.json({ error: consumed.error }, { status: 403 });
      }
    }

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

    const autoVerify = inviteMode || isDevAutoVerifyEnabled();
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

    if (inviteMode && !account.emailVerified) {
      await activateAccountWithoutEmail(db, account.id);
      account.emailVerified = true;
    }

    if (!autoVerify && authMode === "email") {
      try {
        await issueEmailVerification(account.id, account.email, account.username);
      } catch (err) {
        console.error("verification email failed", err);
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
        authMode,
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("register failed", err);
    return NextResponse.json({ error: "Registration unavailable" }, { status: 503 });
  }
}
