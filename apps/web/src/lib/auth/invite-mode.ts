/**
 * Invite-only auth mode  -  no external email required.
 * Optional email transports remain available when AUTH_MODE=email.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, sql } from "@lorsain/db/drizzle";
import { invites, accounts } from "@lorsain/db/schema";
import type { Database } from "@lorsain/db";

export type AuthMode = "invite" | "email" | "dev_auto";

export function getAuthMode(): AuthMode {
  const raw = (process.env.AUTH_MODE ?? "").trim().toLowerCase();
  if (raw === "invite") return "invite";
  if (raw === "email") return "email";
  if (process.env.NODE_ENV !== "production" && process.env.AUTH_DEV_AUTO_VERIFY === "true") {
    return "dev_auto";
  }
  // Default for private community deploy: invite-only without paid email
  if (process.env.NODE_ENV === "production") return "invite";
  return "email";
}

export function isInviteOnlyMode() {
  return getAuthMode() === "invite";
}

export function hashInviteToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** Create a plaintext invite token (return once) + persist hash. */
export async function issueInvite(
  db: Database,
  opts: {
    createdByAccountId?: string | null;
    note?: string;
    maxUses?: number;
    expiresInDays?: number;
  } = {},
) {
  const token = randomBytes(24).toString("base64url");
  const expiresAt =
    opts.expiresInDays != null
      ? new Date(Date.now() + opts.expiresInDays * 86_400_000)
      : new Date(Date.now() + 30 * 86_400_000);

  const [row] = await db
    .insert(invites)
    .values({
      tokenHash: hashInviteToken(token),
      createdByAccountId: opts.createdByAccountId ?? null,
      note: opts.note,
      maxUses: opts.maxUses ?? 1,
      expiresAt,
    })
    .returning({ id: invites.id, expiresAt: invites.expiresAt, maxUses: invites.maxUses });

  return { token, invite: row! };
}

export async function consumeInvite(
  db: Database,
  token: string,
): Promise<{ ok: true; inviteId: string } | { ok: false; error: string }> {
  const tokenHash = hashInviteToken(token);
  const now = new Date();
  const rows = await db.select().from(invites).where(eq(invites.tokenHash, tokenHash)).limit(1);
  const invite = rows[0];
  if (!invite) return { ok: false, error: "Invalid invite" };
  if (invite.revokedAt) return { ok: false, error: "Invite revoked" };
  if (invite.expiresAt && invite.expiresAt.getTime() < now.getTime()) {
    return { ok: false, error: "Invite expired" };
  }
  if (invite.useCount >= invite.maxUses) return { ok: false, error: "Invite already used" };

  const updated = await db
    .update(invites)
    .set({ useCount: sql`${invites.useCount} + 1` })
    .where(
      and(
        eq(invites.id, invite.id),
        isNull(invites.revokedAt),
        gt(invites.expiresAt, now),
        sql`${invites.useCount} < ${invites.maxUses}`,
      ),
    )
    .returning({ id: invites.id });

  if (!updated[0]) return { ok: false, error: "Invite could not be consumed" };
  return { ok: true, inviteId: updated[0].id };
}

/** Stakeholder-issued recovery: mark email verified via invite redemption path. */
export async function activateAccountWithoutEmail(db: Database, accountId: string) {
  await db
    .update(accounts)
    .set({ emailVerified: true, updatedAt: new Date() })
    .where(eq(accounts.id, accountId));
}
