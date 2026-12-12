/**
 * Read-only operational snapshot for the administration panel.
 */
import { and, count, desc, eq, ilike, isNull, or } from "drizzle-orm";
import type { Database } from "../index";
import { accounts, bills, elections, politicians } from "../schema";
import { getWorldTiming, lifecycleStatusLabel } from "./world-timing-authoritative";
import { requireAdmin, type AdminActor } from "./admin-authoritative";

export async function loadAdminOpsSnapshot(db: Database, actor: AdminActor) {
  requireAdmin(actor);
  const timing = await getWorldTiming(db);

  const [
    accountTotal,
    recentAccounts,
    politicianTotal,
    humanPoliticians,
    billRows,
    electionRows,
  ] = await Promise.all([
    db
      .select({ n: count() })
      .from(accounts)
      .where(and(isNull(accounts.deletedAt), eq(accounts.isBanned, false))),
    db
      .select({
        id: accounts.id,
        username: accounts.username,
        email: accounts.email,
        role: accounts.role,
        emailVerified: accounts.emailVerified,
        createdAt: accounts.createdAt,
        lastLoginAt: accounts.lastLoginAt,
      })
      .from(accounts)
      .where(isNull(accounts.deletedAt))
      .orderBy(desc(accounts.createdAt))
      .limit(12),
    db.select({ n: count() }).from(politicians).where(isNull(politicians.retiredAt)),
    db
      .select({ n: count() })
      .from(politicians)
      .where(and(isNull(politicians.retiredAt), eq(politicians.isNpc, false))),
    db
      .select({ status: bills.status, n: count() })
      .from(bills)
      .groupBy(bills.status),
    db
      .select({ status: elections.status, n: count() })
      .from(elections)
      .groupBy(elections.status),
  ]);

  const billsByStatus: Record<string, number> = {};
  for (const row of billRows) billsByStatus[row.status] = Number(row.n);
  const electionsByStatus: Record<string, number> = {};
  for (const row of electionRows) electionsByStatus[row.status] = Number(row.n);

  return {
    timing: {
      ...timing,
      lifecycleLabel: lifecycleStatusLabel(timing.lifecycleStatus),
    },
    accounts: {
      total: Number(accountTotal[0]?.n ?? 0),
      recent: recentAccounts.map((a) => ({
        id: a.id,
        username: a.username,
        email: a.email,
        role: a.role,
        emailVerified: a.emailVerified,
        createdAt: a.createdAt instanceof Date ? a.createdAt.toISOString() : String(a.createdAt),
        lastLoginAt: a.lastLoginAt
          ? a.lastLoginAt instanceof Date
            ? a.lastLoginAt.toISOString()
            : String(a.lastLoginAt)
          : null,
      })),
    },
    politicians: {
      total: Number(politicianTotal[0]?.n ?? 0),
      human: Number(humanPoliticians[0]?.n ?? 0),
    },
    billsByStatus,
    electionsByStatus,
    env: {
      authMode: (process.env.AUTH_MODE ?? "").trim() || "(unset)",
      nodeEnv: process.env.NODE_ENV ?? "(unset)",
    },
  };
}

/** Lightweight account lookup for staff. */
export async function findAccountsByQuery(db: Database, actor: AdminActor, q: string) {
  requireAdmin(actor);
  const needle = q.trim().replace(/[%_]/g, "");
  if (needle.length < 2) return [];
  const pattern = `%${needle}%`;
  const rows = await db
    .select({
      id: accounts.id,
      username: accounts.username,
      email: accounts.email,
      role: accounts.role,
      isBanned: accounts.isBanned,
      suspendedUntil: accounts.suspendedUntil,
      createdAt: accounts.createdAt,
      lastLoginAt: accounts.lastLoginAt,
    })
    .from(accounts)
    .where(
      and(
        isNull(accounts.deletedAt),
        or(ilike(accounts.username, pattern), ilike(accounts.email, pattern)),
      ),
    )
    .orderBy(desc(accounts.createdAt))
    .limit(20);
  return rows.map((a) => ({
    ...a,
    createdAt: a.createdAt instanceof Date ? a.createdAt.toISOString() : String(a.createdAt),
    lastLoginAt: a.lastLoginAt
      ? a.lastLoginAt instanceof Date
        ? a.lastLoginAt.toISOString()
        : String(a.lastLoginAt)
      : null,
    suspendedUntil: a.suspendedUntil
      ? a.suspendedUntil instanceof Date
        ? a.suspendedUntil.toISOString()
        : String(a.suspendedUntil)
      : null,
  }));
}
