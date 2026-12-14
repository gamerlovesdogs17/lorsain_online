/**
 * Member leadership-challenge cooldowns in *active* gameplay time.
 * Progression freezes while the world is paused or awaiting launch.
 * Uses resolveSimulationNow so headless injected clocks advance cooldowns.
 */
import { resolveSimulationNow } from "@lorsain/sim-core";
import type { Database } from "../index";
import { worldState } from "../schema";
import {
  LEADERSHIP_CHALLENGE_COOLDOWN_HOURS_DEFAULT,
  normalizeLeadershipChallengeCooldownHours,
} from "@lorsain/content/leadership-challenge";
import { readMeta, type Meta } from "./world-metadata";
import { getWorldTiming } from "./world-timing-authoritative";

async function simulationNowMs(db: Database): Promise<number> {
  const [row] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  return resolveSimulationNow(row?.metadata).getTime();
}

export type PartyChallengeCooldownEntry = {
  /** Remaining active milliseconds before another member challenge may open. */
  remainingMs: number;
  /** ISO time when remainingMs last started ticking (world running only). */
  lastTickAt: string | null;
};

function readMap(meta: Meta): Record<string, PartyChallengeCooldownEntry> {
  const raw = meta.leadershipChallengeCooldownByParty;
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, PartyChallengeCooldownEntry> = {};
  for (const [partyId, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const row = v as Record<string, unknown>;
    const remainingMs = Number(row.remainingMs);
    if (!Number.isFinite(remainingMs)) continue;
    out[partyId] = {
      remainingMs: Math.max(0, remainingMs),
      lastTickAt: typeof row.lastTickAt === "string" ? row.lastTickAt : null,
    };
  }
  return out;
}

function settleEntry(
  entry: PartyChallengeCooldownEntry,
  nowMs: number,
  worldRunning: boolean,
): PartyChallengeCooldownEntry {
  let remainingMs = entry.remainingMs;
  if (entry.lastTickAt && worldRunning) {
    const started = Date.parse(entry.lastTickAt);
    if (Number.isFinite(started) && started <= nowMs) {
      remainingMs = Math.max(0, remainingMs - (nowMs - started));
    }
  }
  return {
    remainingMs,
    lastTickAt: worldRunning && remainingMs > 0 ? new Date(nowMs).toISOString() : null,
  };
}

export async function getLeadershipChallengeCooldownHours(db: Database): Promise<number> {
  const [row] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const meta = readMeta(row?.metadata);
  if (!("leadershipChallengeCooldownHours" in meta)) {
    return LEADERSHIP_CHALLENGE_COOLDOWN_HOURS_DEFAULT;
  }
  return normalizeLeadershipChallengeCooldownHours(meta.leadershipChallengeCooldownHours);
}

/** Freeze ticking entries when the world pauses (call inside pause transaction). */
export function freezeLeadershipChallengeCooldownsInMeta(meta: Meta, nowMs: number): Meta {
  const map = readMap(meta);
  const next: Record<string, PartyChallengeCooldownEntry> = {};
  for (const [partyId, entry] of Object.entries(map)) {
    // Settle as if still running up to pause instant, then clear lastTickAt.
    const settled = settleEntry(entry, nowMs, true);
    next[partyId] = { remainingMs: settled.remainingMs, lastTickAt: null };
  }
  return { ...meta, leadershipChallengeCooldownByParty: next };
}

/** Resume ticking when the world starts running again. */
export function resumeLeadershipChallengeCooldownsInMeta(meta: Meta, nowMs: number): Meta {
  const map = readMap(meta);
  const next: Record<string, PartyChallengeCooldownEntry> = {};
  const nowIso = new Date(nowMs).toISOString();
  for (const [partyId, entry] of Object.entries(map)) {
    next[partyId] = {
      remainingMs: Math.max(0, entry.remainingMs),
      lastTickAt: entry.remainingMs > 0 ? nowIso : null,
    };
  }
  return { ...meta, leadershipChallengeCooldownByParty: next };
}

export async function getMemberChallengeCooldownStatus(
  db: Database,
  partyId: string,
): Promise<{
  hoursConfigured: number;
  disabled: boolean;
  blocked: boolean;
  remainingMs: number;
}> {
  const hoursConfigured = await getLeadershipChallengeCooldownHours(db);
  if (hoursConfigured <= 0) {
    return { hoursConfigured, disabled: true, blocked: false, remainingMs: 0 };
  }
  const timing = await getWorldTiming(db);
  const worldRunning = timing.lifecycleStatus === "running";
  const [row] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const meta = readMeta(row?.metadata);
  const map = readMap(meta);
  const entry = map[partyId];
  if (!entry) {
    return { hoursConfigured, disabled: false, blocked: false, remainingMs: 0 };
  }
  const nowMs = await simulationNowMs(db);
  const settled = settleEntry(entry, nowMs, worldRunning);
  return {
    hoursConfigured,
    disabled: false,
    blocked: settled.remainingMs > 0,
    remainingMs: settled.remainingMs,
  };
}

/** Start/refresh cooldown after a successful member-initiated challenge. */
export async function startMemberChallengeCooldown(
  db: Database,
  partyId: string,
): Promise<{ hours: number; remainingMs: number }> {
  const hours = await getLeadershipChallengeCooldownHours(db);
  if (hours <= 0) return { hours: 0, remainingMs: 0 };
  const timing = await getWorldTiming(db);
  const worldRunning = timing.lifecycleStatus === "running";
  const nowMs = await simulationNowMs(db);
  const remainingMs = hours * 60 * 60 * 1000;

  const { updateWorldMetadata } = await import("./world-metadata");
  await updateWorldMetadata(db, (meta) => {
    const map = readMap(meta);
    map[partyId] = {
      remainingMs,
      lastTickAt: worldRunning ? new Date(nowMs).toISOString() : null,
    };
    return { ...meta, leadershipChallengeCooldownByParty: map };
  });
  return { hours, remainingMs };
}
