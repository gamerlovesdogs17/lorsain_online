import { worldState } from "@lorsain/db/schema";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";
import { formatGameDate } from "@lorsain/sim-core";
import { getDb } from "@/lib/db";

export type LiveWorldMeta = {
  paused?: boolean;
  pausedAt?: string | null;
  pauseReason?: string | null;
  officialStartedAt?: string | null;
  nextTickDueAt?: string | null;
  registrationMode?: "open" | "invite" | "closed";
  worldInitialized?: boolean;
};

export async function getLiveWorldRow() {
  const rows = await getDb().select().from(worldState).limit(1);
  return rows[0] ?? null;
}

export async function getLiveGameDate(): Promise<string> {
  const ws = await getLiveWorldRow();
  return ws?.gameDate ?? SCENARIO_START_DATE;
}

export async function getLiveGameDateLabel(): Promise<string> {
  return formatGameDate(await getLiveGameDate());
}

export function readWorldMeta(raw: unknown): LiveWorldMeta {
  if (raw && typeof raw === "object") return raw as LiveWorldMeta;
  return {};
}

export async function getRegistrationMode(): Promise<"open" | "invite" | "closed"> {
  const ws = await getLiveWorldRow();
  const meta = readWorldMeta(ws?.metadata);
  if (meta.registrationMode === "invite" || meta.registrationMode === "closed") {
    return meta.registrationMode;
  }
  // Env override for bootstrap before DB meta exists
  const env = (process.env.AUTH_MODE ?? "").trim().toLowerCase();
  if (env === "invite") return "invite";
  if (env === "closed") return "closed";
  return meta.registrationMode === "open" ? "open" : "open";
}
