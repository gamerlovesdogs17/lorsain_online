/**
 * Admin panel smoke / integrity.
 * Helper assertions always run. Live Postgres cases require DATABASE_URL.
 */
import { describe, expect, it, beforeAll, afterEach } from "vitest";
import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { createDb } from "../index";
import { accounts, auditLog, invites, worldState } from "../schema";
import {
  AdminDeniedError,
  appointStaff,
  bootstrapOwnerAccount,
  createInvite,
  grantAdminRole,
  isAdminRole,
  isOwnerBootstrapOpen,
  isOwnerRole,
  listInvites,
  listOpenReports,
  recentAuditLog,
  requireAdmin,
  requireOwner,
  revokeInvite,
  revokeStaff,
} from "./admin-authoritative";

describe("admin helpers (no DB)", () => {
  it("denies unauthorized accounts and recognizes owner as admin", () => {
    expect(() => requireAdmin(null)).toThrow(AdminDeniedError);
    expect(() => requireAdmin({ id: "x", username: "p", role: "player" })).toThrow(/Admin only/);
    expect(() => requireAdmin({ id: "x", username: "m", role: "moderator" })).toThrow(AdminDeniedError);
    expect(isAdminRole("admin")).toBe(true);
    expect(isAdminRole("owner")).toBe(true);
    expect(isOwnerRole("owner")).toBe(true);
    expect(isAdminRole("player")).toBe(false);
    expect(() => requireAdmin({ id: "x", username: "a", role: "admin" })).not.toThrow();
    expect(() => requireAdmin({ id: "x", username: "o", role: "owner" })).not.toThrow();
    expect(() => requireOwner({ id: "x", username: "a", role: "admin" })).toThrow(/Owner only/);
  });

  it("does not grant admin from a shared password or the wrong username", async () => {
    const prev = process.env.ADMIN_BOOTSTRAP_USERNAME;
    process.env.ADMIN_BOOTSTRAP_USERNAME = "stakeholder";
    const fakeDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [],
          }),
        }),
      }),
    };
    await expect(
      grantAdminRole(fakeDb as never, { id: "x", username: "intruder", role: "player" }),
    ).rejects.toThrow(/bootstrap account/);
    process.env.ADMIN_BOOTSTRAP_USERNAME = prev;
  });
});

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("admin integrity (live Postgres)", () => {
  const db = createDb(url!);
  const originalBootstrap = process.env.ADMIN_BOOTSTRAP_USERNAME;
  const originalOwnerSecret = process.env.OWNER_BOOTSTRAP_SECRET;
  const originalReopen = process.env.OWNER_BOOTSTRAP_REOPEN;

  beforeAll(async () => {
    await db.execute(sql`select 1`);
  });

  afterEach(() => {
    if (originalBootstrap === undefined) delete process.env.ADMIN_BOOTSTRAP_USERNAME;
    else process.env.ADMIN_BOOTSTRAP_USERNAME = originalBootstrap;
    if (originalOwnerSecret === undefined) delete process.env.OWNER_BOOTSTRAP_SECRET;
    else process.env.OWNER_BOOTSTRAP_SECRET = originalOwnerSecret;
    if (originalReopen === undefined) delete process.env.OWNER_BOOTSTRAP_REOPEN;
    else process.env.OWNER_BOOTSTRAP_REOPEN = originalReopen;
  });

  async function insertAccount(username: string, role = "player") {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const name = `${username}_${suffix}`.slice(0, 32);
    const [row] = await db
      .insert(accounts)
      .values({
        username: name,
        email: `${name}@example.test`,
        passwordHash: "x",
        emailVerified: true,
        role,
      })
      .returning();
    return row!;
  }

  it("owner bootstrap creates owner once, then closes", async () => {
    const secret = `test-owner-bootstrap-secret-${Date.now()}-xxxxxxxx`;
    process.env.OWNER_BOOTSTRAP_SECRET = secret;
    delete process.env.OWNER_BOOTSTRAP_REOPEN;

    // Demote only synthetic owners created by prior test runs with our username prefix —
    // never blanket-demote every owner/admin on a shared QA database.
    await db
      .update(accounts)
      .set({ role: "player", updatedAt: new Date() })
      .where(and(eq(accounts.role, "owner"), sql`${accounts.username} like 'own_%'`));
    const worlds = await db.select().from(worldState).limit(1);
    if (worlds[0]) {
      const prev = { ...(worlds[0].metadata as Record<string, unknown>) };
      const { ownerBootstrapConsumedAt: _removed, ...meta } = prev;
      void _removed;
      await db.update(worldState).set({ metadata: meta }).where(eq(worldState.id, worlds[0].id));
    }

    const open = await isOwnerBootstrapOpen(db);
    expect(open.open).toBe(true);

    const created = await bootstrapOwnerAccount(db, {
      bootstrapSecret: secret,
      username: `own_${Date.now().toString(36).slice(-6)}`,
      email: `own_${Date.now()}@example.test`,
      passwordHash: "hash",
    });
    expect(created.accountId).toBeTruthy();

    const reloaded = await db.select().from(accounts).where(eq(accounts.id, created.accountId)).limit(1);
    expect(reloaded[0]?.role).toBe("owner");

    await expect(
      bootstrapOwnerAccount(db, {
        bootstrapSecret: secret,
        username: `own2_${Date.now().toString(36).slice(-5)}`,
        email: `own2_${Date.now()}@example.test`,
        passwordHash: "hash",
      }),
    ).rejects.toThrow(/closed|already exists/i);

    const audits = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.eventType, "admin.owner_bootstrap"));
    expect(audits.some((a) => a.targetId === created.accountId)).toBe(true);
  });

  it("owner can appoint and revoke staff; cannot alter owner", async () => {
    const owner = await insertAccount("ownr", "owner");
    const player = await insertAccount("plyr");
    const actor = { id: owner.id, username: owner.username, role: "owner" as const };

    const appointed = await appointStaff(db, actor, {
      targetUsername: player.username,
      role: "admin",
      reason: "trusted operator",
    });
    expect(appointed.role).toBe("admin");

    const asAdmin = await db.select().from(accounts).where(eq(accounts.id, player.id)).limit(1);
    expect(asAdmin[0]?.role).toBe("admin");

    await expect(
      appointStaff(db, actor, {
        targetAccountId: owner.id,
        role: "admin",
        reason: "self demote",
      }),
    ).rejects.toThrow(/own role|owner/i);

    await expect(
      revokeStaff(db, actor, { targetAccountId: owner.id, reason: "nope" }),
    ).rejects.toThrow(/own authority|owner/i);

    const adminActor = { id: player.id, username: player.username, role: "admin" as const };
    await expect(
      appointStaff(db, adminActor, {
        targetUsername: owner.username,
        role: "admin",
        reason: "escalate",
      }),
    ).rejects.toThrow(/Owner only/);

    const revoked = await revokeStaff(db, actor, {
      targetAccountId: player.id,
      reason: "end of term",
    });
    expect(revoked.username).toBe(player.username);
    const after = await db.select().from(accounts).where(eq(accounts.id, player.id)).limit(1);
    expect(after[0]?.role).toBe("player");
  });

  it("bootstraps the named username once and writes audit (legacy)", async () => {
    const account = await insertAccount("boot");
    process.env.ADMIN_BOOTSTRAP_USERNAME = account.username;

    const staffRows = await db
      .select({ n: count() })
      .from(accounts)
      .where(and(inArray(accounts.role, ["admin", "owner"]), isNull(accounts.deletedAt)));
    const staffN = Number(staffRows[0]?.n ?? 0);

    if (staffN > 0) {
      // Shared QA DBs keep real staff — never blanket-demote them. Assert refusal instead.
      await expect(
        grantAdminRole(db, {
          id: account.id,
          username: account.username,
          role: account.role,
        }),
      ).rejects.toThrow(/already completed|already exists/i);
      const untouched = await db.select().from(accounts).where(eq(accounts.id, account.id)).limit(1);
      expect(untouched[0]?.role).toBe("player");
      return;
    }

    const first = await grantAdminRole(db, {
      id: account.id,
      username: account.username,
      role: account.role,
    });
    expect(first.alreadyAdmin).toBe(false);

    const reloaded = await db.select().from(accounts).where(eq(accounts.id, account.id)).limit(1);
    expect(reloaded[0]?.role).toBe("admin");

    const second = await grantAdminRole(db, {
      id: account.id,
      username: account.username,
      role: "admin",
    });
    expect(second.alreadyAdmin).toBe(true);

    const audits = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.eventType, "admin.bootstrap_legacy"));
    expect(audits.some((a) => a.targetId === account.id)).toBe(true);
  });

  it("cannot self-promote via bootstrap when username does not match", async () => {
    const account = await insertAccount("nope");
    process.env.ADMIN_BOOTSTRAP_USERNAME = "someone_else_entirely";
    await expect(
      grantAdminRole(db, { id: account.id, username: account.username, role: "player" }),
    ).rejects.toThrow(AdminDeniedError);
    const reloaded = await db.select().from(accounts).where(eq(accounts.id, account.id)).limit(1);
    expect(reloaded[0]?.role).toBe("player");
  });

  it("bootstrap once — refuses a second distinct account when an admin already exists", async () => {
    await insertAccount("existingadm", "admin");
    const claimant = await insertAccount("secondboot");
    process.env.ADMIN_BOOTSTRAP_USERNAME = claimant.username;
    await expect(
      grantAdminRole(db, { id: claimant.id, username: claimant.username, role: "player" }),
    ).rejects.toThrow(/already completed|already exists/i);

    const reloaded = await db.select().from(accounts).where(eq(accounts.id, claimant.id)).limit(1);
    expect(reloaded[0]?.role).toBe("player");
  });

  it("writes audit when creating and revoking an invite; unauthorized list is denied", async () => {
    const player = await insertAccount("plyr");
    expect(() => requireAdmin({ id: player.id, username: player.username, role: player.role })).toThrow(
      AdminDeniedError,
    );

    const admin = await insertAccount("adm", "admin");
    const actor = { id: admin.id, username: admin.username, role: "admin" as const };

    const created = await createInvite(db, actor, { note: "smoke", maxUses: 1 });
    expect(created.token.length).toBeGreaterThan(8);

    const listed = await listInvites(db, actor);
    expect(listed.some((i) => i.id === created.invite.id)).toBe(true);

    await revokeInvite(db, actor, created.invite.id);
    const after = await listInvites(db, actor);
    const row = after.find((i) => i.id === created.invite.id);
    expect(row?.revokedAt).toBeTruthy();

    const audits = await recentAuditLog(db, actor, 50);
    expect(audits.some((a) => a.eventType === "admin.invite_created" && a.targetId === created.invite.id)).toBe(
      true,
    );
    expect(audits.some((a) => a.eventType === "admin.invite_revoked" && a.targetId === created.invite.id)).toBe(
      true,
    );

    const reports = await listOpenReports(db, actor);
    expect(Array.isArray(reports)).toBe(true);
  });
});
