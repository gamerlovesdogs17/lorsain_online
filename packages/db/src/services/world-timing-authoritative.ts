/**
 * World pause / resume and registration mode — server authoritative.
 * While paused: players may still act; NPCs and time do not advance.
 * Institutional deadlines freeze remaining real time and restore on resume.
 */
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { Database } from "../index";
import {
  auditLog,
  bills,
  electionWindows,
  institutionalVotes,
  legislativeVotes,
  partyLeadershipContests,
  politicians,
  worldState,
} from "../schema";
import { AdminDeniedError, isAdminRole, type AdminActor } from "./admin-authoritative";
import { selectPlaceholderNpcBills } from "./npc-bill-cleanup";
import {
  freezeMapFromRows,
  MS_PER_DAY,
  nextTickDuePlus24h,
  restoreAbsolute,
} from "./deadline-freeze";
import { readMeta, updateWorldMetadata, type Meta } from "./world-metadata";

export type RegistrationMode = "open" | "invite" | "closed";

export type WorldLifecycleStatus =
  | "awaiting_launch"
  | "paused"
  | "running"
  | "unverified";

export type WorldTiming = {
  worldId: string;
  gameDate: string;
  tickIndex: number;
  paused: boolean;
  pausedAt: string | null;
  pauseReason: string | null;
  officialStartedAt: string | null;
  nextTickDueAt: string | null;
  /** What players currently experience. */
  registrationMode: RegistrationMode;
  /** Explicit DB value, or null when falling back to AUTH_MODE / default. */
  storedRegistrationMode: RegistrationMode | null;
  lifecycleStatus: WorldLifecycleStatus;
  lastTickWorker: string | null;
  deadlineFreeze: Record<string, number>;
};

/**
 * Precedence: explicit DB setting (including open) → AUTH_MODE env → open.
 */
export function resolveRegistrationMode(
  metaMode: unknown,
  envAuthMode: string | undefined | null,
): RegistrationMode {
  if (metaMode === "open" || metaMode === "invite" || metaMode === "closed") {
    return metaMode;
  }
  const env = (envAuthMode ?? "").trim().toLowerCase();
  if (env === "invite") return "invite";
  if (env === "closed") return "closed";
  if (env === "open") return "open";
  return "open";
}

export function deriveWorldLifecycleStatus(input: {
  officialStartedAt: string | null;
  paused: boolean;
  nextTickDueAt: string | null;
}): WorldLifecycleStatus {
  if (!input.officialStartedAt) return "awaiting_launch";
  if (input.paused) return "paused";
  if (
    typeof input.nextTickDueAt !== "string" ||
    !Number.isFinite(Date.parse(input.nextTickDueAt))
  ) {
    return "unverified";
  }
  return "running";
}

export function lifecycleStatusLabel(status: WorldLifecycleStatus): string {
  switch (status) {
    case "awaiting_launch":
      return "Awaiting official launch";
    case "paused":
      return "World paused";
    case "running":
      return "World running";
    case "unverified":
      return "World status unverified";
  }
}

function asTiming(row: typeof worldState.$inferSelect): WorldTiming {
  const meta = readMeta(row.metadata);
  const mode = meta.registrationMode;
  const storedRegistrationMode: RegistrationMode | null =
    mode === "invite" || mode === "closed" || mode === "open" ? mode : null;
  const officialStartedAt =
    typeof meta.officialStartedAt === "string" ? meta.officialStartedAt : null;
  const paused = meta.paused === true;
  const nextTickDueAt =
    typeof meta.nextTickDueAt === "string" ? meta.nextTickDueAt : null;
  return {
    worldId: row.id,
    gameDate: row.gameDate,
    tickIndex: row.tickIndex,
    paused,
    pausedAt: typeof meta.pausedAt === "string" ? meta.pausedAt : null,
    pauseReason: typeof meta.pauseReason === "string" ? meta.pauseReason : null,
    officialStartedAt,
    nextTickDueAt,
    storedRegistrationMode,
    registrationMode: resolveRegistrationMode(mode, process.env.AUTH_MODE),
    lifecycleStatus: deriveWorldLifecycleStatus({
      officialStartedAt,
      paused,
      nextTickDueAt: paused ? null : nextTickDueAt,
    }),
    lastTickWorker:
      typeof meta.lastTickWorker === "string" ? meta.lastTickWorker : null,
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
  const result = await updateWorldMetadata(db, (meta) => ({
    ...meta,
    registrationMode: mode,
  }));
  if (!result.ok) throw new AdminDeniedError(result.error, 500);
  await db.insert(auditLog).values({
    eventType: "admin.registration_mode",
    actorAccountId: actor.id,
    targetEntity: "world_state",
    targetId: result.row.id,
    payload: { mode, reason: reason.trim() },
  });
  const timing = await getWorldTiming(db);
  return {
    ok: true as const,
    mode,
    storedRegistrationMode: timing.storedRegistrationMode,
    registrationMode: timing.registrationMode,
    timing,
  };
}

async function collectDeadlineRows(tx: Database, nowMs: number, meta: Meta) {
  const rows: Array<{ key: string; at: Date | string | null | undefined }> = [];
  if (typeof meta.nextProcessingDueAt === "string") {
    rows.push({ key: "tick:processing", at: meta.nextProcessingDueAt });
  }
  if (typeof meta.nextTickDueAt === "string") {
    rows.push({ key: "tick:next", at: meta.nextTickDueAt });
  }

  const windows = await tx.select().from(electionWindows).limit(200);
  for (const w of windows) {
    const prefix = `election:${w.electionId}`;
    rows.push(
      { key: `${prefix}:filingOpensAt`, at: w.filingOpensAt },
      { key: `${prefix}:filingClosesAt`, at: w.filingClosesAt },
      { key: `${prefix}:campaignOpensAt`, at: w.campaignOpensAt },
      { key: `${prefix}:campaignClosesAt`, at: w.campaignClosesAt },
      { key: `${prefix}:votingOpensAt`, at: w.votingOpensAt },
      { key: `${prefix}:votingClosesAt`, at: w.votingClosesAt },
    );
  }

  const legVotes = await tx
    .select()
    .from(legislativeVotes)
    .where(inArray(legislativeVotes.status, ["scheduled", "open"]))
    .limit(200);
  for (const v of legVotes) {
    rows.push(
      { key: `legvote:${v.id}:opensAt`, at: v.opensAt },
      { key: `legvote:${v.id}:closesAt`, at: v.closesAt },
    );
  }

  const openBills = await tx
    .select({ id: bills.id, voteOpensAt: bills.voteOpensAt, voteClosesAt: bills.voteClosesAt })
    .from(bills)
    .where(ne(bills.status, "enacted"))
    .limit(300);
  for (const b of openBills) {
    if (b.voteOpensAt) rows.push({ key: `bill:${b.id}:voteOpensAt`, at: b.voteOpensAt });
    if (b.voteClosesAt) rows.push({ key: `bill:${b.id}:voteClosesAt`, at: b.voteClosesAt });
  }

  const instVotes = await tx
    .select()
    .from(institutionalVotes)
    .where(eq(institutionalVotes.status, "open"))
    .limit(200);
  for (const v of instVotes) {
    rows.push(
      { key: `instvote:${v.id}:opensAt`, at: v.opensAt },
      { key: `instvote:${v.id}:closesAt`, at: v.closesAt },
    );
  }

  const contests = await tx
    .select()
    .from(partyLeadershipContests)
    .where(and(eq(partyLeadershipContests.status, "open"), isNull(partyLeadershipContests.resolvedAt)))
    .limit(100);
  for (const c of contests) {
    if (c.closesAt) rows.push({ key: `partycontest:${c.id}:closesAt`, at: c.closesAt });
  }

  return freezeMapFromRows(rows, nowMs);
}

async function applyDeadlineFreeze(
  tx: Database,
  freeze: Record<string, number>,
  nowMs: number,
) {
  for (const [key, remaining] of Object.entries(freeze)) {
    const restored = restoreAbsolute(remaining, nowMs);
    if (!restored) continue;

    if (key.startsWith("election:")) {
      const [, electionId, field] = key.split(":");
      if (!electionId || !field) continue;
      const patch: Record<string, Date> = { [field]: restored };
      // drizzle needs typed columns — map known fields
      if (field === "filingOpensAt") {
        await tx
          .update(electionWindows)
          .set({ filingOpensAt: restored })
          .where(eq(electionWindows.electionId, electionId));
      } else if (field === "filingClosesAt") {
        await tx
          .update(electionWindows)
          .set({ filingClosesAt: restored })
          .where(eq(electionWindows.electionId, electionId));
      } else if (field === "campaignOpensAt") {
        await tx
          .update(electionWindows)
          .set({ campaignOpensAt: restored })
          .where(eq(electionWindows.electionId, electionId));
      } else if (field === "campaignClosesAt") {
        await tx
          .update(electionWindows)
          .set({ campaignClosesAt: restored })
          .where(eq(electionWindows.electionId, electionId));
      } else if (field === "votingOpensAt") {
        await tx
          .update(electionWindows)
          .set({ votingOpensAt: restored })
          .where(eq(electionWindows.electionId, electionId));
      } else if (field === "votingClosesAt") {
        await tx
          .update(electionWindows)
          .set({ votingClosesAt: restored })
          .where(eq(electionWindows.electionId, electionId));
      }
      void patch;
      continue;
    }

    if (key.startsWith("legvote:")) {
      const [, voteId, field] = key.split(":");
      if (!voteId) continue;
      if (field === "opensAt") {
        await tx.update(legislativeVotes).set({ opensAt: restored }).where(eq(legislativeVotes.id, voteId));
      } else if (field === "closesAt") {
        await tx.update(legislativeVotes).set({ closesAt: restored }).where(eq(legislativeVotes.id, voteId));
      }
      continue;
    }

    if (key.startsWith("bill:")) {
      const [, billId, field] = key.split(":");
      if (!billId) continue;
      if (field === "voteOpensAt") {
        await tx.update(bills).set({ voteOpensAt: restored }).where(eq(bills.id, billId));
      } else if (field === "voteClosesAt") {
        await tx.update(bills).set({ voteClosesAt: restored }).where(eq(bills.id, billId));
      }
      continue;
    }

    if (key.startsWith("instvote:")) {
      const [, voteId, field] = key.split(":");
      if (!voteId) continue;
      if (field === "opensAt") {
        await tx
          .update(institutionalVotes)
          .set({ opensAt: restored })
          .where(eq(institutionalVotes.id, voteId));
      } else if (field === "closesAt") {
        await tx
          .update(institutionalVotes)
          .set({ closesAt: restored })
          .where(eq(institutionalVotes.id, voteId));
      }
      continue;
    }

    if (key.startsWith("partycontest:")) {
      const [, contestId, field] = key.split(":");
      if (!contestId) continue;
      if (field === "closesAt") {
        await tx
          .update(partyLeadershipContests)
          .set({ closesAt: restored })
          .where(eq(partyLeadershipContests.id, contestId));
      }
    }
  }
}

/** Shared authoritative pause (full deadline freeze). Used by admin UI and ops script. */
export async function pauseWorldAuthoritative(
  db: Database,
  opts: { reason: string; actorAccountId?: string | null; eventType?: string },
) {
  if (!opts.reason.trim()) throw new AdminDeniedError("Reason required", 400);

  return db.transaction(async (tx) => {
    await tx.execute(sql`select id from world_state limit 1 for update`);
    const row = (await tx.select().from(worldState).limit(1))[0];
    if (!row) throw new AdminDeniedError("World not initialized", 503);
    const meta = readMeta(row.metadata);
    if (meta.paused === true) {
      return { ok: true as const, alreadyPaused: true as const, freezeCount: 0 };
    }

    const now = Date.now();
    const freeze = await collectDeadlineRows(tx as unknown as Database, now, meta);

    meta.paused = true;
    meta.pausedAt = new Date(now).toISOString();
    meta.pauseReason = opts.reason.trim();
    meta.deadlineFreeze = freeze;
    const { resolveSimulationNow } = await import("@lorsain/sim-core");
    const { freezeLeadershipChallengeCooldownsInMeta } = await import(
      "./leadership-challenge-cooldown"
    );
    // Cooldown uses gameplay/sim clock; operational pause stamp stays wall-clock above.
    Object.assign(
      meta,
      freezeLeadershipChallengeCooldownsInMeta(meta, resolveSimulationNow(meta).getTime()),
    );

    await tx.update(worldState).set({ metadata: meta }).where(eq(worldState.id, row.id));
    await tx.insert(auditLog).values({
      eventType: opts.eventType ?? "admin.world_paused",
      actorAccountId: opts.actorAccountId ?? null,
      targetEntity: "world_state",
      targetId: row.id,
      payload: { reason: opts.reason.trim(), freezeKeys: Object.keys(freeze).length },
    });
    return { ok: true as const, alreadyPaused: false as const, freezeCount: Object.keys(freeze).length };
  });
}

export async function pauseWorld(
  db: Database,
  actor: AdminActor,
  opts: { reason: string },
) {
  if (!isAdminRole(actor.role)) throw new AdminDeniedError("Admin only");
  return pauseWorldAuthoritative(db, {
    reason: opts.reason,
    actorAccountId: actor.id,
    eventType: "admin.world_paused",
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
    await tx.execute(sql`select id from world_state limit 1 for update`);
    const row = (await tx.select().from(worldState).limit(1))[0];
    if (!row) throw new AdminDeniedError("World not initialized", 503);
    const meta = readMeta(row.metadata);
    if (meta.paused !== true) {
      return { ok: true as const, alreadyRunning: true as const, firstStart: false as const };
    }

    const now = Date.now();
    const pausedAtMs =
      typeof meta.pausedAt === "string" ? Date.parse(meta.pausedAt) : Number.NaN;
    const priorPausedMs =
      typeof meta.cumulativePausedMs === "number" && Number.isFinite(meta.cumulativePausedMs)
        ? meta.cumulativePausedMs
        : 0;
    if (Number.isFinite(pausedAtMs) && pausedAtMs <= now) {
      meta.cumulativePausedMs = priorPausedMs + (now - pausedAtMs);
    }

    const freeze =
      meta.deadlineFreeze && typeof meta.deadlineFreeze === "object"
        ? (meta.deadlineFreeze as Record<string, number>)
        : {};
    const firstStart = !meta.officialStartedAt;
    const MS_PER_HOUR = 60 * 60 * 1000;
    if (firstStart) {
      meta.officialStartedAt = new Date(now).toISOString();
      // Phase 6.3: first processing due in 1h; monthly boundary hint in 24h.
      meta.nextProcessingDueAt = new Date(now + MS_PER_HOUR).toISOString();
      meta.nextTickDueAt = new Date(now + MS_PER_DAY).toISOString();
      if (typeof meta.processingTickIndex !== "number") {
        meta.processingTickIndex = Number(row.tickIndex) * 24;
      }
    } else {
      if (typeof freeze["tick:processing"] === "number") {
        meta.nextProcessingDueAt =
          restoreAbsolute(freeze["tick:processing"], now)?.toISOString() ?? null;
      } else if (typeof meta.nextProcessingDueAt !== "string") {
        // Legacy worlds: derive from monthly due or start hourly cadence now+1h.
        meta.nextProcessingDueAt =
          typeof freeze["tick:next"] === "number"
            ? restoreAbsolute(freeze["tick:next"], now)?.toISOString() ??
              new Date(now + MS_PER_HOUR).toISOString()
            : new Date(now + MS_PER_HOUR).toISOString();
      }
      if (typeof freeze["tick:next"] === "number") {
        meta.nextTickDueAt = restoreAbsolute(freeze["tick:next"], now)?.toISOString() ?? null;
      } else if (typeof meta.nextTickDueAt === "string") {
        // keep
      } else {
        meta.nextTickDueAt = new Date(now + MS_PER_DAY).toISOString();
      }
      if (typeof meta.processingTickIndex !== "number") {
        meta.processingTickIndex = Number(row.tickIndex) * 24;
      }
    }

    await applyDeadlineFreeze(tx as unknown as Database, freeze, now);

    meta.paused = false;
    meta.pausedAt = null;
    meta.pauseReason = null;
    meta.deadlineFreeze = {};
    const { resolveSimulationNow } = await import("@lorsain/sim-core");
    const { resumeLeadershipChallengeCooldownsInMeta } = await import(
      "./leadership-challenge-cooldown"
    );
    Object.assign(
      meta,
      resumeLeadershipChallengeCooldownsInMeta(meta, resolveSimulationNow(meta).getTime()),
    );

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
        restoredDeadlines: Object.keys(freeze).length,
      },
    });
    return { ok: true as const, alreadyRunning: false as const, firstStart };
  });
}

async function loadNpcNonEnactedBillCandidates(db: Database) {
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

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    isNpcSponsor: r.isNpc === true,
    metadata: (r.metadata ?? {}) as Record<string, unknown>,
  }));
}

/** Preview-only: list seed NPC bills that would be removed by clearPlaceholderNpcBills. */
export async function previewPlaceholderNpcBills(db: Database) {
  const candidates = await loadNpcNonEnactedBillCandidates(db);
  const toRemove = selectPlaceholderNpcBills(candidates);
  return {
    scannedNpcNonEnacted: candidates.length,
    matched: toRemove.length,
    bills: toRemove.map((b) => ({ id: b.id, title: b.title, status: b.status })),
  };
}

/**
 * Narrow audited cleanup of seed / placeholder NPC bills.
 * Requires NPC sponsor, non-enacted status, and placeholder signature.
 * Never deletes enacted laws or human-sponsored legislation.
 */
export async function clearPlaceholderNpcBills(db: Database, actor: AdminActor | null) {
  const candidates = await loadNpcNonEnactedBillCandidates(db);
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

export { nextTickDuePlus24h, MS_PER_DAY };
