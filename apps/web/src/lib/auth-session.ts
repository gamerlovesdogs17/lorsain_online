import { cookies } from "next/headers";
import { eq, and, gt } from "@lorsain/db/drizzle";
import { accounts, sessions } from "@lorsain/db/schema";
import { getDb } from "./db";
import {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  generateSessionToken,
  hashToken,
} from "./session-token";

export type SessionAccount = {
  id: string;
  username: string;
  email: string;
  emailVerified: boolean;
  role: string;
  /** ISO timestamp when a temporary suspension ends; null if not suspended. */
  suspendedUntil?: string | null;
};

export async function createSession(accountId: string, meta?: { userAgent?: string; ipAddress?: string }) {
  const db = getDb();
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    accountId,
    tokenHash,
    expiresAt,
    userAgent: meta?.userAgent ?? null,
    ipAddress: meta?.ipAddress ?? null,
  });

  // COOKIE_SECURE=true required for HTTPS production; leave unset for local HTTP next start.
  const secure = process.env.COOKIE_SECURE === "true";
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });

  return { token, expiresAt };
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = getDb();
    await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }
  jar.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === "true",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getCurrentAccount(): Promise<SessionAccount | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const db = getDb();
  const tokenHash = hashToken(token);
  const now = new Date();

  const rows = await db
    .select({
      id: accounts.id,
      username: accounts.username,
      email: accounts.email,
      emailVerified: accounts.emailVerified,
      role: accounts.role,
      isBanned: accounts.isBanned,
      deletedAt: accounts.deletedAt,
      suspendedUntil: accounts.suspendedUntil,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .innerJoin(accounts, eq(sessions.accountId, accounts.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  const row = rows[0];
  if (!row || row.isBanned || row.deletedAt) return null;

  return {
    id: row.id,
    username: row.username,
    email: row.email,
    emailVerified: row.emailVerified,
    role: row.role,
    suspendedUntil: row.suspendedUntil ? row.suspendedUntil.toISOString() : null,
  };
}
