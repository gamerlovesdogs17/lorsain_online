/**
 * Pure helpers for freezing and restoring institutional deadline timestamps
 * across a world pause. Remaining real-time intervals are preserved.
 */

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type DeadlineSnapshot = {
  key: string;
  remainingMs: number;
};

export function remainingMs(at: Date | string | null | undefined, nowMs: number): number | null {
  if (at == null) return null;
  const t = at instanceof Date ? at.getTime() : new Date(at).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, t - nowMs);
}

export function restoreAbsolute(remaining: number | undefined, nowMs: number): Date | null {
  if (typeof remaining !== "number" || !Number.isFinite(remaining)) return null;
  return new Date(nowMs + Math.max(0, remaining));
}

export const MS_PER_HOUR = 60 * 60 * 1000;

/** Next due instant after `intervalHours`, stepping forward if already past. */
export function nextDueAfterIntervalHours(
  priorDueIso: string | null | undefined,
  nowMs: number,
  intervalHours: number,
): string {
  const step = Math.max(1, intervalHours) * MS_PER_HOUR;
  if (priorDueIso) {
    const prior = new Date(priorDueIso).getTime();
    if (Number.isFinite(prior)) {
      let next = prior + step;
      while (next <= nowMs) next += step;
      return new Date(next).toISOString();
    }
  }
  return new Date(nowMs + step).toISOString();
}

/**
 * @deprecated Prefer nextDueAfterIntervalHours with WORLD_CONFIG.processing.realIntervalHours.
 * Kept for callers that still express a 24h monthly-boundary step.
 */
export function nextTickDuePlus24h(priorDueIso: string | null | undefined, nowMs: number): string {
  return nextDueAfterIntervalHours(priorDueIso, nowMs, 24);
}

export function freezeMapFromRows(
  rows: Array<{ key: string; at: Date | string | null | undefined }>,
  nowMs: number,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) {
    const rem = remainingMs(row.at, nowMs);
    if (rem == null) continue;
    out[row.key] = rem;
  }
  return out;
}
