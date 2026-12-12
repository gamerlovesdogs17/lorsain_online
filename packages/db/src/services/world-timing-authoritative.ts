/**
 * World pause / resume and registration mode — server authoritative.
 * While paused: players may still act; NPCs and time do not advance.
 */
import { and, eq, inArray, ne } from "drizzle-orm";
import type { Database } from "../index";
import { auditLog, bills, politicians, worldState } from "../schema";
import { AdminDeniedError, isAdminRole, type AdminActor } from "./admin-authoritative";
import { selectPlaceholderNpcBills } from "./npc-bill-cleanup";

export type RegistrationMode = "open" | "invite" | "closed";

export type WorldTiming = {
  worldId: string;
  gameDate: string;
  tickIndex: number;
  paused: boolean;
  pausedAt: string | null;
  pauseReason: string | null;
  officialStartedAt: string | null;
  nextTickDueAt: string | null;
  registrationMode: RegistrationMode;
  deadlineFreeze: Record<string, number>;
};

type Meta = Record<string, unknown>;

function readMeta(raw: unknown): Meta {
  return raw && typeof raw === "object" ? { ...(raw as Meta) } : {};
}

function asTiming(row: typeof worldState.$inferSelect): WorldTiming {
  const meta = readMeta(row.metadata);
  const mode = meta.registrationMode;
  return {
    worldId: row.id,
    gameDate: row.gameDate,
    tickIndex: row.tickIndex,
    paused: meta.paused === true,
    pausedAt: typeof meta.pausedAt === "string" ? meta.pausedAt : null,
    pauseReason: typeof meta.pauseReason === "string" ? meta.pauseReason : null,
    officialStartedAt: typeof meta.officialStartedAt === "string" ? meta.officialStartedAt : null,
    nextTickDueAt: typeof meta.nextTickDueAt === "string" ? meta.nextTickDueAt : null,
    registrationMode:
      mode === "invite" || mode === "closed" || mode === "open" ? mode : "open",
    deadlineFreeze:
      meta.deadlineFreeze && typeof meta.deadlineFreeze === "object"
        ? (meta.deadlineFreeze as Record<string, number>)
        : {},
  };
}

async function loadWorld(db: Database) {
  const rows = await db.select().from(worldState).limit(1);
  if (!rows[0]) throw new AdminDeniedError("World not initialized", 503);
  return rows[0];
}

export async function getWorldTiming(db: Database): Promise<WorldTiming> {
  return asTiming(await loadWorld(db));
}

export async function isWorldPaused(db: Database): Promise<boolean> {
  return (await getWorldTiming(db)).paused;
}

export async function setRegistrationMode(
  db: Database,
  actor: AdminActor,
  mode: RegistrationMode,
  reason: string,
) {
  if (!isAdminRole(actor.role)) throw new AdminDeniedError("Admin only");
  if (!reason.trim()) throw new AdminDeniedError("Reason required", 400);
  const row = await loadWorld(db);
  const meta = readMeta(row.metadata);
  meta.registrationMode = mode;
  await db.update(worldState).set({ metadata: meta }).where(eq(worldState.id, row.id));
  await db.insert(auditLog).values({
    eventType: "admin.registration_mode",
    actorAccountId: actor.id,
    targetEntity: "world_state",
    targetId: row.id,
    payload: { mode, reason: reason.trim() },
  });
  return { ok: true as const, mode };
}

export async function pauseWorld(
  db: Database,
  actor: AdminActor,
  opts: { reason: string },
) {
  if (!isAdminRole(actor.role)) throw new AdminDeniedError("Admin only");
  if (!opts.reason.trim()) throw new AdminDeniedError("Reason required", 400);

  return db.transaction(async (tx) => {
    const row = (await tx.select().from(worldState).limit(1))[0];
    if (!row) throw new AdminDeniedError("World not initialized", 503);
    const meta = readMeta(row.metadata);
    if (meta.paused === true) {
      return { ok: true as const, alreadyPaused: true as const };
    }

    const now = Date.now();
    const freeze: Record<string, number> = {};
    if (typeof meta.nextTickDueAt === "string") {
      freeze["tick:next"] = Math.max(0, new Date(meta.nextTickDueAt).getTime() - now);
    }

    meta.paused = true;
    meta.pausedAt = new Date(now).toISOString();
    meta.pauseReason = opts.reason.trim();
    meta.deadlineFreeze = freeze;

    await tx.update(worldState).set({ metadata: meta }).where(eq(worldState.id, row.id));
    await tx.insert(auditLog).values({
      eventType: "admin.world_paused",
      actorAccountId: actor.id,
      targetEntity: "world_state",
      targetId: row.id,
      payload: { reason: opts.reason.trim(), freeze },
    });
    return { ok: true as const, alreadyPaused: false as const };
  });
}

export async function resumeWorld(
  db: Database,
  actor: AdminActor,
  opts: { reason: string },
) {
  if (!isAdminRole(actor.role)) throw new AdminDeniedError("Admin only");
  if (!opts.reason.trim()) throw new AdminDeniedError("Reason required", 400);

  return db.transaction(async (tx) => {
    const row = (await tx.select().from(worldState).limit(1))[0];
    if (!row) throw new AdminDeniedError("World not initialized", 503);
    const meta = readMeta(row.metadata);
    if (meta.paused !== true) {
      return { ok: true as const, alreadyRunning: true as const, firstStart: false as const };
    }

    const now = Date.now();
    const freeze =
      meta.deadlineFreeze && typeof meta.deadlineFreeze === "object"
        ? (meta.deadlineFreeze as Record<string, number>)
        : {};
    const firstStart = !meta.officialStartedAt;
    if (firstStart) {
      meta.officialStartedAt = new Date(now).toISOString();
      meta.nextTickDueAt = new Date(now + 24 * 60 * 60 * 1000).toISOString();
    } else if (typeof freeze["tick:next"] === "number") {
      meta.nextTickDueAt = new Date(now + freeze["tick:next"]).toISOString();
    } else if (typeof meta.nextTickDueAt === "string") {
      // keep existing schedule if freeze missing
    } else {
      meta.nextTickDueAt = new Date(now + 24 * 60 * 60 * 1000).toISOString();
    }

    meta.paused = false;
    meta.pausedAt = null;
    meta.pauseReason = null;
    meta.deadlineFreeze = {};

    await tx.update(worldState).set({ metadata: meta }).where(eq(worldState.id, row.id));
    await tx.insert(auditLog).values({
      eventType: "admin.world_resumed",
      actorAccountId: actor.id,
      targetEntity: "world_state",
      targetId: row.id,
      payload: {
        reason: opts.reason.trim(),
        firstStart,
        nextTickDueAt: meta.nextTickDueAt,
      },
    });
    return { ok: true as const, alreadyRunning: false as const, firstStart };
  });
}

/**
 * Narrow audited cleanup of seed / placeholder NPC bills.
 * Requires NPC sponsor, non-enacted status, and placeholder signature.
 * Never deletes enacted laws or human-sponsored legislation.
 */
export async function clearPlaceholderNpcBills(db: Database, actor: AdminActor | null) {
  const rows = await db
    .select({
      id: bills.id,
      title: bills.title,
      status: bills.status,
      metadata: bills.metadata,
      isNpc: politicians.isNpc,
    })
    .from(bills)
    .innerJoin(politicians, eq(bills.introducedBy, politicians.id))
    .where(and(eq(politicians.isNpc, true), ne(bills.status, "enacted")));

  const candidates = rows.map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    isNpcSponsor: r.isNpc === true,
    metadata: (r.metadata ?? {}) as Record<string, unknown>,
  }));
  const toRemove = selectPlaceholderNpcBills(candidates);
  if (toRemove.length === 0) {
    return { matched: 0, before: candidates.length, removedIds: [] as string[] };
  }

  const removed = await db
    .delete(bills)
    .where(
      inArray(
        bills.id,
        toRemove.map((b) => b.id),
      ),
    )
    .returning({ id: bills.id, title: bills.title });

  if (actor) {
    await db.insert(auditLog).values({
      eventType: "admin.placeholder_bills_cleared",
      actorAccountId: actor.id,
      targetEntity: "bills",
      payload: {
        matched: removed.length,
        scannedNpcNonEnacted: candidates.length,
        ids: removed.map((r) => r.id),
        titles: removed.map((r) => r.title),
      },
    });
  }
  return {
    matched: removed.length,
    before: candidates.length,
    removedIds: removed.map((r) => r.id),
  };
}
