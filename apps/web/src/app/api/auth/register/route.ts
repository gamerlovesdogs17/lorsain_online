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
} from "@/lib/auth/invite-mode";
import { getRegistrationMode } from "@/lib/live-world";
import { z } from "zod";

const InviteRegisterSchema = RegisterSchema.extend({
  inviteToken: z.string().min(16).max(200),
});

const attempts = new Map<string, number[]>();

function allowRegister(ip: string) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const stamps = (attempts.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (stamps.length >= 10) {
    attempts.set(ip, stamps);
    return false;
  }
  stamps.push(now);
  attempts.set(ip, stamps);
  return true;
}

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  if (!allowRegister(ip)) {
    return NextResponse.json({ error: "Registration rate limit exceeded" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const regMode = await getRegistrationMode();
  if (regMode === "closed") {
    return NextResponse.json({ error: "Registration is closed" }, { status: 403 });
  }

  const inviteMode = regMode === "invite";
  const authMode = getAuthMode();
  const parsed = inviteMode
    ? InviteRegisterSchema.safeParse(body)
    : RegisterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: inviteMode
          ? "Invitation token and account details required"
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

  try {
    const db = getDb();

    if (inviteMode) {
      if (!inviteToken) {
        return NextResponse.json({ error: "Invitation token required" }, { status: 403 });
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

    // Open registration: verify without external email. Invite mode same.
    const autoVerify =
      inviteMode || regMode === "open" || isDevAutoVerifyEnabled();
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
      ipAddress: ip === "unknown" ? undefined : ip,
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
        registrationMode: regMode,
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("register failed", err);
    return NextResponse.json({ error: "Registration unavailable" }, { status: 503 });
  }
}
