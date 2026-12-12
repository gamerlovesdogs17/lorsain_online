/**
 * Secondary administration — thin, server-authoritative.
 * Roles: owner > admin > moderator > player.
 * Humans are never converted to NPCs from this module.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "../index";
import {
  accounts,
  auditLog,
  contentReports,
  invites,
  moderationAppeals,
  politicians,
  worldState,
} from "../schema";
import { inspectPopulation, type PopulationInspection } from "./population-authoritative";

export type StaffRole = "owner" | "admin" | "moderator" | "player";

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

export function isOwnerRole(role: string | null | undefined): boolean {
  return role === "owner";
}

export function isAdminRole(role: string | null | undefined): boolean {
  return role === "admin" || role === "owner";
}

export function isModeratorRole(role: string | null | undefined): boolean {
  return role === "moderator" || isAdminRole(role);
}

export function requireAdmin<T extends { role: string }>(
  account: T | null | undefined,
): asserts account is T {
  if (!account || !isAdminRole(account.role)) {
    throw new AdminDeniedError("Admin only");
  }
}

export function requireOwner<T extends { role: string }>(
  account: T | null | undefined,
): asserts account is T {
  if (!account || !isOwnerRole(account.role)) {
    throw new AdminDeniedError("Owner only");
  }
}

function usernamesMatch(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** @deprecated Prefer OWNER_BOOTSTRAP_SECRET flow. Kept for one-release migration. */
function bootstrapUsername(): string {
  return (process.env.ADMIN_BOOTSTRAP_USERNAME ?? "").trim();
}

export function isBootstrapUsername(username: string): boolean {
  const expected = bootstrapUsername();
  return expected.length > 0 && usernamesMatch(username, expected);
}

function secretsEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

type WorldMeta = Record<string, unknown>;

function readWorldMeta(raw: unknown): WorldMeta {
  return raw && typeof raw === "object" ? { ...(raw as WorldMeta) } : {};
}

async function loadWorldMeta(db: Database): Promise<{ id: string; meta: WorldMeta } | null> {
  const rows = await db.select({ id: worldState.id, metadata: worldState.metadata }).from(worldState).limit(1);
  if (!rows[0]) return null;
  return { id: rows[0].id, meta: readWorldMeta(rows[0].metadata) };
}

export async function isOwnerBootstrapOpen(db: Database): Promise<{
  open: boolean;
  reason?: string;
}> {
  const owners = await db
    .select({ n: count() })
    .from(accounts)
    .where(and(eq(accounts.role, "owner"), isNull(accounts.deletedAt)));
  if (Number(owners[0]?.n ?? 0) > 0) {
    return { open: false, reason: "owner_exists" };
  }
  const world = await loadWorldMeta(db);
  if (world?.meta.ownerBootstrapConsumedAt && process.env.OWNER_BOOTSTRAP_REOPEN !== "true") {
    return { open: false, reason: "bootstrap_consumed" };
  }
  const secret = (process.env.OWNER_BOOTSTRAP_SECRET ?? "").trim();
  if (secret.length < 32) {
    return { open: false, reason: "secret_not_configured" };
  }
  return { open: true };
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
 * Single-use owner registration using OWNER_BOOTSTRAP_SECRET.
 * Creates the first owner account without an invite. Closes permanently after success
 * unless OWNER_BOOTSTRAP_REOPEN=true (authorized recovery when no owner exists).
 */
export async function bootstrapOwnerAccount(
  db: Database,
  opts: {
    bootstrapSecret: string;
    username: string;
    email: string;
    passwordHash: string;
  },
): Promise<{ accountId: string; username: string }> {
  const expected = (process.env.OWNER_BOOTSTRAP_SECRET ?? "").trim();
  if (expected.length < 32) {
    throw new AdminDeniedError("Owner bootstrap is not configured", 503);
  }
  if (!secretsEqual(opts.bootstrapSecret.trim(), expected)) {
    throw new AdminDeniedError("Invalid bootstrap secret", 403);
  }

  const open = await isOwnerBootstrapOpen(db);
  if (!open.open) {
    throw new AdminDeniedError(`Owner bootstrap closed (${open.reason})`, 403);
  }

  const username = opts.username.trim();
  const email = opts.email.trim().toLowerCase();
  if (!/^[a-zA-Z0-9_]{3,32}$/.test(username)) {
    throw new AdminDeniedError("Invalid username", 400);
  }
  if (!email.includes("@") || email.length > 200) {
    throw new AdminDeniedError("Invalid email", 400);
  }

  return db.transaction(async (tx) => {
    const owners = await tx
      .select({ n: count() })
      .from(accounts)
      .where(and(eq(accounts.role, "owner"), isNull(accounts.deletedAt)));
    if (Number(owners[0]?.n ?? 0) > 0) {
      throw new AdminDeniedError("Owner already exists", 403);
    }

    const [inserted] = await tx
      .insert(accounts)
      .values({
        username,
        email,
        passwordHash: opts.passwordHash,
        emailVerified: true,
        role: "owner",
      })
      .returning({ id: accounts.id, username: accounts.username });

    if (!inserted) throw new AdminDeniedError("Could not create owner", 500);

    const world = await tx.select().from(worldState).limit(1);
    if (world[0]) {
      const meta = readWorldMeta(world[0].metadata);
      meta.ownerBootstrapConsumedAt = new Date().toISOString();
      meta.ownerAccountId = inserted.id;
      await tx
        .update(worldState)
        .set({ metadata: meta, updatedAt: new Date() })
        .where(eq(worldState.id, world[0].id));
    }

    await tx.insert(auditLog).values({
      eventType: "admin.owner_bootstrap",
      actorAccountId: inserted.id,
      targetEntity: "account",
      targetId: inserted.id,
      payload: { username: inserted.username },
    });

    return { accountId: inserted.id, username: inserted.username };
  });
}

/**
 * Legacy username bootstrap → admin (not owner). Prefer bootstrapOwnerAccount.
 */
export async function grantAdminRole(
  db: Database,
  actor: { id: string; username: string; role: string },
): Promise<{ alreadyAdmin: boolean }> {
  if (actor.role === "owner" || actor.role === "admin") {
    return { alreadyAdmin: true };
  }
  const expected = bootstrapUsername();
  if (!expected) {
    throw new AdminDeniedError(
      "Use OWNER_BOOTSTRAP_SECRET owner setup — ADMIN_BOOTSTRAP_USERNAME is legacy only",
    );
  }
  if (!usernamesMatch(actor.username, expected)) {
    throw new AdminDeniedError("Not the bootstrap account");
  }

  const rows = await db.select().from(accounts).where(eq(accounts.id, actor.id)).limit(1);
  const row = rows[0];
  if (!row || !usernamesMatch(row.username, expected)) {
    throw new AdminDeniedError("Not the bootstrap account");
  }

  const existingStaff = await db
    .select({ n: count() })
    .from(accounts)
    .where(inArray(accounts.role, ["admin", "owner"]));
  if (Number(existingStaff[0]?.n ?? 0) > 0) {
    throw new AdminDeniedError("Staff bootstrap already completed");
  }

  await db.update(accounts).set({ role: "admin", updatedAt: new Date() }).where(eq(accounts.id, row.id));
  await writeAudit(db, {
    eventType: "admin.bootstrap_legacy",
    actorAccountId: row.id,
    targetEntity: "account",
    targetId: row.id,
    payload: { username: row.username, role: "admin" },
  });
  return { alreadyAdmin: false };
}

/** Owner appoints an admin or moderator. Cannot create another owner. */
export async function appointStaff(
  db: Database,
  actor: AdminActor,
  opts: {
    targetAccountId?: string;
    targetUsername?: string;
    role: "admin" | "moderator";
    reason: string;
  },
) {
  requireOwner(actor);
  if (!opts.reason.trim()) throw new AdminDeniedError("Reason required", 400);
  if (opts.role !== "admin" && opts.role !== "moderator") {
    throw new AdminDeniedError("Only admin or moderator may be appointed", 400);
  }

  return db.transaction(async (tx) => {
    let target:
      | typeof accounts.$inferSelect
      | undefined;

    if (opts.targetAccountId?.trim()) {
      const rows = await tx
        .select()
        .from(accounts)
        .where(eq(accounts.id, opts.targetAccountId.trim()))
        .limit(1);
      target = rows[0];
    } else if (opts.targetUsername?.trim()) {
      const needle = opts.targetUsername.trim().toLowerCase();
      const rows = await tx
        .select()
        .from(accounts)
        .where(sql`lower(${accounts.username}) = ${needle}`)
        .limit(1);
      target = rows[0];
    } else {
      throw new AdminDeniedError("targetAccountId or targetUsername required", 400);
    }

    if (!target || target.deletedAt) throw new AdminDeniedError("Account not found", 404);
    if (target.id === actor.id) {
      throw new AdminDeniedError("Cannot change your own role this way", 400);
    }
    if (target.role === "owner") {
      throw new AdminDeniedError("Cannot alter the owner account", 403);
    }

    await tx
      .update(accounts)
      .set({ role: opts.role, updatedAt: new Date() })
      .where(eq(accounts.id, target.id));

    await tx.insert(auditLog).values({
      eventType: "admin.staff_appointed",
      actorAccountId: actor.id,
      targetEntity: "account",
      targetId: target.id,
      payload: {
        previousRole: target.role,
        role: opts.role,
        reason: opts.reason.trim(),
        username: target.username,
      },
    });

    return { ok: true as const, username: target.username, role: opts.role, accountId: target.id };
  });
}

/** Owner revokes admin/moderator back to player. Cannot revoke owner. */
export async function revokeStaff(
  db: Database,
  actor: AdminActor,
  opts: { targetAccountId: string; reason: string },
) {
  requireOwner(actor);
  if (!opts.reason.trim()) throw new AdminDeniedError("Reason required", 400);
  if (opts.targetAccountId === actor.id) {
    throw new AdminDeniedError("Owner cannot revoke their own authority", 403);
  }

  return db.transaction(async (tx) => {
    const [target] = await tx
      .select()
      .from(accounts)
      .where(eq(accounts.id, opts.targetAccountId))
      .limit(1);
    if (!target || target.deletedAt) throw new AdminDeniedError("Account not found", 404);
    if (target.role === "owner") {
      throw new AdminDeniedError("Cannot revoke the owner", 403);
    }
    if (target.role === "player") {
      return { ok: true as const, alreadyPlayer: true as const, username: target.username };
    }

    await tx
      .update(accounts)
      .set({ role: "player", updatedAt: new Date() })
      .where(eq(accounts.id, target.id));

    await tx.insert(auditLog).values({
      eventType: "admin.staff_revoked",
      actorAccountId: actor.id,
      targetEntity: "account",
      targetId: target.id,
      payload: {
        previousRole: target.role,
        role: "player",
        reason: opts.reason.trim(),
        username: target.username,
      },
    });

    return { ok: true as const, username: target.username };
  });
}

export async function listStaffAccounts(db: Database, actor: AdminActor) {
  requireAdmin(actor);
  return db
    .select({
      id: accounts.id,
      username: accounts.username,
      role: accounts.role,
      createdAt: accounts.createdAt,
      lastLoginAt: accounts.lastLoginAt,
    })
    .from(accounts)
    .where(and(inArray(accounts.role, ["owner", "admin", "moderator"]), isNull(accounts.deletedAt)))
    .orderBy(sql`case ${accounts.role} when 'owner' then 0 when 'admin' then 1 else 2 end`, accounts.username);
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
