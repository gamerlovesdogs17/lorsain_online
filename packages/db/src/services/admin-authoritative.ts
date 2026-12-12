/**
 * Phase 4 secondary administration — thin, server-authoritative.
 * Staff role is `admin` on individual accounts. No shared password promotion.
 * Humans are never converted to NPCs from this module.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import type { Database } from "../index";
import {
  accounts,
  auditLog,
  contentReports,
  invites,
  moderationAppeals,
  politicians,
} from "../schema";
import { inspectPopulation, type PopulationInspection } from "./population-authoritative";

export type AdminActor = {
  id: string;
  username: string;
  role: string;
};

export class AdminDeniedError extends Error {
  readonly status: number;
  constructor(message = "Forbidden", status = 403) {
    super(message);
    this.name = "AdminDeniedError";
    this.status = status;
  }
}

export function isAdminRole(role: string | null | undefined): boolean {
  return role === "admin";
}

export function requireAdmin<T extends { role: string }>(
  account: T | null | undefined,
): asserts account is T {
  if (!account || !isAdminRole(account.role)) {
    throw new AdminDeniedError("Admin only");
  }
}

function bootstrapUsername(): string {
  return (process.env.ADMIN_BOOTSTRAP_USERNAME ?? "").trim();
}

function usernamesMatch(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function isBootstrapUsername(username: string): boolean {
  const expected = bootstrapUsername();
  return expected.length > 0 && usernamesMatch(username, expected);
}

function hashInviteToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

async function writeAudit(
  db: Database,
  opts: {
    eventType: string;
    actorAccountId: string | null;
    targetEntity?: string;
    targetId?: string | null;
    payload?: Record<string, unknown>;
  },
) {
  await db.insert(auditLog).values({
    eventType: opts.eventType,
    actorAccountId: opts.actorAccountId,
    targetEntity: opts.targetEntity ?? null,
    targetId: opts.targetId ?? null,
    payload: opts.payload ?? {},
  });
}

/**
 * One-time promotion of the account named in ADMIN_BOOTSTRAP_USERNAME.
 * The caller must *be* that account. A shared password cannot grant admin.
 */
export async function grantAdminRole(
  db: Database,
  actor: { id: string; username: string; role: string },
): Promise<{ alreadyAdmin: boolean }> {
  const expected = bootstrapUsername();
  if (!expected) {
    throw new AdminDeniedError("Admin bootstrap is not configured");
  }
  if (!usernamesMatch(actor.username, expected)) {
    throw new AdminDeniedError("Not the bootstrap account");
  }

  const rows = await db.select().from(accounts).where(eq(accounts.id, actor.id)).limit(1);
  const row = rows[0];
  if (!row || !usernamesMatch(row.username, expected)) {
    throw new AdminDeniedError("Not the bootstrap account");
  }
  if (row.role === "admin") {
    return { alreadyAdmin: true };
  }

  // Bootstrap once: refuse if any other admin already exists.
  const existingAdmins = await db
    .select({ n: count() })
    .from(accounts)
    .where(eq(accounts.role, "admin"));
  if (Number(existingAdmins[0]?.n ?? 0) > 0) {
    throw new AdminDeniedError(
      "Admin bootstrap already completed — an admin account already exists",
    );
  }

  await db
    .update(accounts)
    .set({ role: "admin", updatedAt: new Date() })
    .where(eq(accounts.id, row.id));

  await writeAudit(db, {
    eventType: "admin.bootstrap",
    actorAccountId: row.id,
    targetEntity: "account",
    targetId: row.id,
    payload: { username: row.username, previousRole: row.role, role: "admin" },
  });

  return { alreadyAdmin: false };
}

export async function populationSnapshot(
  db: Database,
  actor: AdminActor,
): Promise<PopulationInspection> {
  requireAdmin(actor);
  return inspectPopulation(db);
}

export async function listOpenReports(db: Database, actor: AdminActor, limit = 100) {
  requireAdmin(actor);
  return db
    .select({
      id: contentReports.id,
      category: contentReports.category,
      details: contentReports.details,
      status: contentReports.status,
      targetType: contentReports.targetType,
      createdAt: contentReports.createdAt,
      politicianId: politicians.id,
      politicianName: politicians.fullName,
      politicianSlug: politicians.slug,
      portraitKey: politicians.portraitKey,
      reporterUsername: accounts.username,
    })
    .from(contentReports)
    .leftJoin(politicians, eq(contentReports.targetPoliticianId, politicians.id))
    .leftJoin(accounts, eq(contentReports.reporterAccountId, accounts.id))
    .where(eq(contentReports.status, "open"))
    .orderBy(desc(contentReports.createdAt))
    .limit(limit);
}

export async function listAppeals(
  db: Database,
  actor: AdminActor,
  opts: { status?: string; limit?: number } = {},
) {
  requireAdmin(actor);
  const status = opts.status ?? "open";
  const limit = opts.limit ?? 50;
  const base = db
    .select({
      id: moderationAppeals.id,
      accountId: moderationAppeals.accountId,
      reportId: moderationAppeals.reportId,
      reason: moderationAppeals.reason,
      status: moderationAppeals.status,
      createdAt: moderationAppeals.createdAt,
      resolutionNote: moderationAppeals.resolutionNote,
      username: accounts.username,
    })
    .from(moderationAppeals)
    .leftJoin(accounts, eq(moderationAppeals.accountId, accounts.id));

  const filtered = status === "all" ? base : base.where(eq(moderationAppeals.status, status));
  return filtered.orderBy(desc(moderationAppeals.createdAt)).limit(limit);
}

export async function resolveAppeal(
  db: Database,
  actor: AdminActor,
  opts: { appealId: string; status: "accepted" | "rejected"; note?: string },
) {
  requireAdmin(actor);
  if (!["accepted", "rejected"].includes(opts.status)) {
    throw new AdminDeniedError("Invalid appeal status", 400);
  }

  const existing = await db
    .select()
    .from(moderationAppeals)
    .where(eq(moderationAppeals.id, opts.appealId))
    .limit(1);
  const appeal = existing[0];
  if (!appeal || appeal.status !== "open") {
    throw new AdminDeniedError("Appeal not found", 404);
  }

  const now = new Date();
  await db
    .update(moderationAppeals)
    .set({
      status: opts.status,
      resolvedAt: now,
      resolverAccountId: actor.id,
      resolutionNote: opts.note ?? null,
    })
    .where(eq(moderationAppeals.id, opts.appealId));

  if (opts.status === "accepted") {
    await db
      .update(accounts)
      .set({
        isBanned: false,
        banReason: null,
        suspendedUntil: null,
        updatedAt: now,
      })
      .where(eq(accounts.id, appeal.accountId));
  }

  await writeAudit(db, {
    eventType: "admin.appeal_resolved",
    actorAccountId: actor.id,
    targetEntity: "moderation_appeal",
    targetId: appeal.id,
    payload: {
      status: opts.status,
      note: opts.note ?? null,
      accountId: appeal.accountId,
      previousStatus: appeal.status,
    },
  });

  return { ok: true as const };
}

export async function recentAuditLog(db: Database, actor: AdminActor, limit = 50) {
  requireAdmin(actor);
  return db.select().from(auditLog).orderBy(desc(auditLog.createdAt), desc(auditLog.id)).limit(limit);
}

export async function listInvites(db: Database, actor: AdminActor, limit = 50) {
  requireAdmin(actor);
  return db
    .select({
      id: invites.id,
      note: invites.note,
      maxUses: invites.maxUses,
      useCount: invites.useCount,
      expiresAt: invites.expiresAt,
      revokedAt: invites.revokedAt,
      createdAt: invites.createdAt,
    })
    .from(invites)
    .orderBy(desc(invites.createdAt))
    .limit(limit);
}

export async function createInvite(
  db: Database,
  actor: AdminActor,
  opts: { note?: string; maxUses?: number; expiresInDays?: number } = {},
) {
  requireAdmin(actor);
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + (opts.expiresInDays ?? 30) * 86_400_000);
  const [row] = await db
    .insert(invites)
    .values({
      tokenHash: hashInviteToken(token),
      createdByAccountId: actor.id,
      note: opts.note ?? null,
      maxUses: opts.maxUses ?? 1,
      expiresAt,
    })
    .returning({
      id: invites.id,
      expiresAt: invites.expiresAt,
      maxUses: invites.maxUses,
      note: invites.note,
    });

  await writeAudit(db, {
    eventType: "admin.invite_created",
    actorAccountId: actor.id,
    targetEntity: "invite",
    targetId: row!.id,
    payload: { note: opts.note ?? null, maxUses: opts.maxUses ?? 1 },
  });

  return { token, invite: row! };
}

export async function revokeInvite(db: Database, actor: AdminActor, inviteId: string) {
  requireAdmin(actor);
  const [row] = await db
    .update(invites)
    .set({ revokedAt: new Date() })
    .where(and(eq(invites.id, inviteId), isNull(invites.revokedAt)))
    .returning({ id: invites.id });
  if (!row) {
    throw new AdminDeniedError("Invite not found or already revoked", 404);
  }
  await writeAudit(db, {
    eventType: "admin.invite_revoked",
    actorAccountId: actor.id,
    targetEntity: "invite",
    targetId: row.id,
  });
  return { ok: true as const };
}

export async function loadAdminDashboard(db: Database, actor: AdminActor) {
  requireAdmin(actor);
  const [population, reports, appeals, audit, inviteRows, reportCount, appealCount] =
    await Promise.all([
      inspectPopulation(db),
      listOpenReports(db, actor),
      listAppeals(db, actor, { status: "open" }),
      recentAuditLog(db, actor, 50),
      listInvites(db, actor),
      db
        .select({ n: count() })
        .from(contentReports)
        .where(eq(contentReports.status, "open")),
      db
        .select({ n: count() })
        .from(moderationAppeals)
        .where(eq(moderationAppeals.status, "open")),
    ]);

  return {
    population,
    openReportCount: Number(reportCount[0]?.n ?? reports.length),
    openAppealCount: Number(appealCount[0]?.n ?? appeals.length),
    reports,
    appeals,
    audit,
    invites: inviteRows,
  };
}
