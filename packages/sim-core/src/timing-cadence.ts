/**
 * Phase 6.3 — separate processing ticks from calendar months.
 *
 * Processing tick: every `processing.realIntervalHours` of *active* real time.
 * In-game month: every `processing.ticksPerMonth` processing ticks
 *   (= `calendar.activeRealHoursPerMonth` active real hours).
 *
 * Political term lengths are measured in in-game months / years, not processing ticks.
 */
import { WORLD_CONFIG } from "@lorsain/content/world-config";

export const MS_PER_HOUR = 3_600_000;

export function processingIntervalHours(): number {
  return WORLD_CONFIG.processing.realIntervalHours;
}

export function processingIntervalMs(): number {
  return processingIntervalHours() * MS_PER_HOUR;
}

export function processingTicksPerMonth(): number {
  return WORLD_CONFIG.processing.ticksPerMonth;
}

export function activeRealHoursPerMonth(): number {
  return WORLD_CONFIG.calendar.activeRealHoursPerMonth;
}

/** Months of in-game calendar that should elapse after `activeHours` of unpaused sim time. */
export function monthsElapsedForActiveHours(activeHours: number): number {
  const perMonth = activeRealHoursPerMonth();
  if (!Number.isFinite(activeHours) || activeHours < 0 || perMonth <= 0) return 0;
  return Math.floor(activeHours / perMonth);
}

/** Processing ticks that become eligible after `activeHours` of unpaused sim time. */
export function processingTicksEligibleForActiveHours(activeHours: number): number {
  const interval = processingIntervalHours();
  if (!Number.isFinite(activeHours) || activeHours < 0 || interval <= 0) return 0;
  return Math.floor(activeHours / interval);
}

export function isMonthBoundaryProcessingTick(processingTickIndex: number): boolean {
  const per = processingTicksPerMonth();
  if (per <= 0 || !Number.isFinite(processingTickIndex) || processingTickIndex <= 0) return false;
  return processingTickIndex % per === 0;
}

/**
 * Bootstrap processing tick index from a legacy month-based `tickIndex`
 * so existing worlds do not re-fire past monthly boundaries.
 */
export function processingTickIndexFromMonthIndex(monthIndex: number): number {
  const m = Math.max(0, Math.floor(Number(monthIndex) || 0));
  return m * processingTicksPerMonth();
}

/** Next due instant after a processing interval, stepping forward if already past. */
export function nextDueAfterIntervalHours(
  priorDueIso: string | null | undefined,
  nowMs: number,
  intervalHours: number = processingIntervalHours(),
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

export type TimingCadenceProjection = {
  processingTicks: number;
  monthsAdvanced: number;
  yearsAdvanced: number;
  monthBoundaryReached: boolean;
};

/** Deterministic projection for regression tests (active / unpaused time only). */
export function projectActiveCadence(activeRealHours: number): TimingCadenceProjection {
  const processingTicks = processingTicksEligibleForActiveHours(activeRealHours);
  const monthsAdvanced = monthsElapsedForActiveHours(activeRealHours);
  return {
    processingTicks,
    monthsAdvanced,
    yearsAdvanced: Math.floor(monthsAdvanced / 12),
    monthBoundaryReached: monthsAdvanced > 0,
  };
}

export function presidentialTermRealDays(): number {
  return (
    WORLD_CONFIG.simulation.presidentialTermYears *
    12 *
    (activeRealHoursPerMonth() / 24)
  );
}

export function assemblyTermRealDays(): number {
  return (
    WORLD_CONFIG.simulation.assemblyTermYears * 12 * (activeRealHoursPerMonth() / 24)
  );
}
