import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "@lorsain/db/drizzle";
import { emailVerificationTokens, accounts } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";
import { getEmailTransport } from "./index";

const TTL_MS = 24 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 10 * 60 * 1000;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function isDevAutoVerifyEnabled() {
  if (process.env.NODE_ENV === "production") return false;
  return process.env.AUTH_DEV_AUTO_VERIFY === "true";
}

export async function issueEmailVerification(accountId: string, email: string, username: string) {
  const db = getDb();

  // Rate: max 3 / hour; cooldown between sends
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentRows = await db
    .select({ id: emailVerificationTokens.id, createdAt: emailVerificationTokens.createdAt })
    .from(emailVerificationTokens)
    .where(eq(emailVerificationTokens.accountId, accountId));
  const lastHour = recentRows.filter((r) => r.createdAt > hourAgo);
  if (lastHour.length >= 3) {
    throw new Error("Verification email rate limit exceeded");
  }
  const newest = recentRows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  if (newest && Date.now() - newest.createdAt.getTime() < RESEND_COOLDOWN_MS) {
    throw new Error("Please wait before requesting another verification email");
  }

  const token = randomBytes(32).toString("base64url");
  await db.insert(emailVerificationTokens).values({
    accountId,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + TTL_MS),
  });

  const base = process.env.APP_BASE_URL ?? "http://127.0.0.1:3011";
  const link = `${base}/verify-email?token=${token}`;
  await getEmailTransport().send({
    to: email,
    subject: "Verify your Lorsain Online account",
    text: `Hello ${username},\n\nVerify your email: ${link}\n\nThis link expires in 24 hours.\n`,
    html: `<p>Hello ${username},</p><p><a href="${link}">Verify your email</a></p><p>This link expires in 24 hours.</p>`,
  });

  return { sent: true };
}

export async function consumeVerificationToken(token: string) {
  const db = getDb();
  const tokenHash = hashToken(token);
  const rows = await db
    .select()
    .from(emailVerificationTokens)
    .where(
      and(
        eq(emailVerificationTokens.tokenHash, tokenHash),
        isNull(emailVerificationTokens.usedAt),
        gt(emailVerificationTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return { ok: false as const, reason: "invalid_or_expired" };

  await db
    .update(emailVerificationTokens)
    .set({ usedAt: new Date() })
    .where(eq(emailVerificationTokens.id, row.id));
  await db
    .update(accounts)
    .set({ emailVerified: true, updatedAt: new Date() })
    .where(eq(accounts.id, row.accountId));

  return { ok: true as const, accountId: row.accountId };
}
