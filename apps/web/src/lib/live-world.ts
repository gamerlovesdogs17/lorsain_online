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

export type RegistrationMode = "open" | "invite" | "closed";

/**
 * Precedence:
 * 1. Explicit world metadata registrationMode (including "open")
 * 2. AUTH_MODE env only when no database setting exists
 * 3. Open registration by default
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

export async function getRegistrationMode(): Promise<RegistrationMode> {
  const ws = await getLiveWorldRow();
  const meta = readWorldMeta(ws?.metadata);
  return resolveRegistrationMode(meta.registrationMode, process.env.AUTH_MODE);
}
