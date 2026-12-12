import { formatGameDate } from "@lorsain/sim-core";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { getLiveWorldRow, readWorldMeta } from "@/lib/live-world";

export type WorldLifecycleStatus =
  | "awaiting_launch"
  | "paused"
  | "running"
  | "unverified";

export type PublicWorldStatus = {
  status: WorldLifecycleStatus;
  label: string;
  detail: string;
  gameDateLabel: string | null;
  paused: boolean;
  pauseReason: string | null;
  officialStartedAt: string | null;
  nextTickDueAt: string | null;
  serverNow: string;
  actionsPerTick: number;
  pausedActivitiesNote: string | null;
};

const PAUSED_NOTE =
  "While paused, competitive political actions are suspended. You may still register, create a character, communicate, and browse.";

/**
 * Derive lifecycle status from authoritative world metadata.
 * Never reports "running" unless official start and timing can be verified.
 */
export function deriveWorldLifecycleStatus(input: {
  officialStartedAt: string | null;
  paused: boolean;
  nextTickDueAt: string | null;
  lastTickAt: string | null;
  lastTickWorker: string | null;
  serverNowMs: number;
}): WorldLifecycleStatus {
  if (!input.officialStartedAt) return "awaiting_launch";
  if (input.paused) return "paused";

  const dueOk =
    typeof input.nextTickDueAt === "string" &&
    Number.isFinite(Date.parse(input.nextTickDueAt));
  // Timing must be present. Worker identity or a recent tick strengthens confidence
  // after the world has advanced at least once; first day after launch may only
  // have nextTickDueAt from resume/official start.
  if (!dueOk) return "unverified";

  const workerKnown =
    typeof input.lastTickWorker === "string" && input.lastTickWorker.length > 0;
  const lastTickMs =
    typeof input.lastTickAt === "string" ? Date.parse(input.lastTickAt) : Number.NaN;
  const hasTickHistory = Number.isFinite(lastTickMs);

  if (workerKnown || hasTickHistory || dueOk) {
    return "running";
  }
  return "unverified";
}

export function statusLabel(status: WorldLifecycleStatus): string {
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

export function statusDetail(status: WorldLifecycleStatus, pauseReason: string | null): string {
  switch (status) {
    case "awaiting_launch":
      return "The world calendar has not been officially started.";
    case "paused":
      return pauseReason?.trim()
        ? `Paused: ${pauseReason.trim()}`
        : "The simulation clock is frozen.";
    case "running":
      return "The monthly clock is advancing on schedule.";
    case "unverified":
      return "Timing or worker state could not be confirmed. Do not assume the world is running.";
  }
}

export async function getPublicWorldStatus(): Promise<PublicWorldStatus> {
  const serverNow = new Date();
  const ws = await getLiveWorldRow();
  const meta = readWorldMeta(ws?.metadata);
  const paused = meta.paused === true;
  const officialStartedAt =
    typeof meta.officialStartedAt === "string" ? meta.officialStartedAt : null;
  const nextTickDueAt =
    typeof meta.nextTickDueAt === "string" ? meta.nextTickDueAt : null;
  const lastTickWorker =
    typeof (meta as { lastTickWorker?: unknown }).lastTickWorker === "string"
      ? (meta as { lastTickWorker: string }).lastTickWorker
      : null;
  const rawLastTick = ws?.lastTickAt as string | Date | null | undefined;
  const lastTickAt =
    typeof rawLastTick === "string"
      ? rawLastTick
      : rawLastTick && typeof rawLastTick === "object" && "toISOString" in rawLastTick
        ? rawLastTick.toISOString()
        : null;

  const status = deriveWorldLifecycleStatus({
    officialStartedAt,
    paused,
    nextTickDueAt: paused ? null : nextTickDueAt,
    lastTickAt,
    lastTickWorker,
    serverNowMs: serverNow.getTime(),
  });

  const gameDate = ws?.gameDate ?? null;

  return {
    status,
    label: statusLabel(status),
    detail: statusDetail(status, meta.pauseReason ?? null),
    gameDateLabel: gameDate ? formatGameDate(gameDate) : null,
    paused,
    pauseReason: meta.pauseReason ?? null,
    officialStartedAt,
    nextTickDueAt: status === "running" ? nextTickDueAt : paused ? null : nextTickDueAt,
    serverNow: serverNow.toISOString(),
    actionsPerTick: WORLD_CONFIG.actions.standardActionsPerTick,
    pausedActivitiesNote: status === "paused" ? PAUSED_NOTE : null,
  };
}
