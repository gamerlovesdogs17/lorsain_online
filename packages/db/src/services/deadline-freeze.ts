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

/** Next monthly advance is always +24h from the prior due instant (or now if missing). */
export function nextTickDuePlus24h(priorDueIso: string | null | undefined, nowMs: number): string {
  if (priorDueIso) {
    const prior = new Date(priorDueIso).getTime();
    if (Number.isFinite(prior)) {
      // If we advanced because due was in the past, step forward in 24h increments until future.
      let next = prior + MS_PER_DAY;
      while (next <= nowMs) next += MS_PER_DAY;
      return new Date(next).toISOString();
    }
  }
  return new Date(nowMs + MS_PER_DAY).toISOString();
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
