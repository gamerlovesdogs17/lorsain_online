import { formatGameDate } from "@lorsain/sim-core";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import {
  deriveWorldLifecycleStatus,
  lifecycleStatusLabel,
  type WorldLifecycleStatus,
} from "@lorsain/db/services/world-timing";
import { getLiveWorldRow, readWorldMeta } from "@/lib/live-world";

export type { WorldLifecycleStatus };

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
  workerHeartbeatAt: string | null;
  workerHealthy: boolean | null;
};

const PAUSED_NOTE =
  "While paused, competitive political actions are suspended. You may still register, create a character, communicate, and browse.";

export { deriveWorldLifecycleStatus };

export function statusLabel(status: WorldLifecycleStatus): string {
  return lifecycleStatusLabel(status);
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

  const workerHeartbeatAt =
    typeof meta.workerHeartbeatAt === "string" ? meta.workerHeartbeatAt : null;
  const heartbeatAgeMs = workerHeartbeatAt
    ? serverNow.getTime() - new Date(workerHeartbeatAt).getTime()
    : null;
  const workerHealthy =
    heartbeatAgeMs == null ? null : Number.isFinite(heartbeatAgeMs) && heartbeatAgeMs < 120_000;

  let status = deriveWorldLifecycleStatus({
    officialStartedAt,
    paused,
    nextTickDueAt: paused ? null : nextTickDueAt,
  });
  // A scheduled deadline alone does not prove the worker is alive.
  if (status === "running" && workerHealthy === false) {
    status = "unverified";
  }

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
    workerHeartbeatAt,
    workerHealthy,
  };
}
