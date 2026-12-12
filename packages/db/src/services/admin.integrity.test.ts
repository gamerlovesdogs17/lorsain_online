/**
 * Admin panel smoke / integrity.
 * Helper assertions always run. Live Postgres cases require DATABASE_URL.
 */
import { describe, expect, it, beforeAll, afterEach } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createDb } from "../index";
import { accounts, auditLog, invites } from "../schema";
import {
  AdminDeniedError,
  createInvite,
  grantAdminRole,
  isAdminRole,
  listInvites,
  listOpenReports,
  recentAuditLog,
  requireAdmin,
  revokeInvite,
} from "./admin-authoritative";

describe("admin helpers (no DB)", () => {
  it("denies unauthorized accounts", () => {
    expect(() => requireAdmin(null)).toThrow(AdminDeniedError);
    expect(() => requireAdmin({ id: "x", username: "p", role: "player" })).toThrow(/Admin only/);
    expect(() => requireAdmin({ id: "x", username: "m", role: "moderator" })).toThrow(AdminDeniedError);
    expect(isAdminRole("admin")).toBe(true);
    expect(isAdminRole("player")).toBe(false);
    expect(() => requireAdmin({ id: "x", username: "a", role: "admin" })).not.toThrow();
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

  beforeAll(async () => {
    await db.execute(sql`select 1`);
  });

  afterEach(() => {
    if (originalBootstrap === undefined) delete process.env.ADMIN_BOOTSTRAP_USERNAME;
    else process.env.ADMIN_BOOTSTRAP_USERNAME = originalBootstrap;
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

  it("bootstraps the named username once and writes audit", async () => {
    // Clear prior admins so this suite can exercise a fresh one-time claim.
    await db.update(accounts).set({ role: "player", updatedAt: new Date() }).where(eq(accounts.role, "admin"));

    const account = await insertAccount("boot");
    process.env.ADMIN_BOOTSTRAP_USERNAME = account.username;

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
      .where(eq(auditLog.eventType, "admin.bootstrap"));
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
    // Seed an admin directly so prior suite rows do not matter.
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
