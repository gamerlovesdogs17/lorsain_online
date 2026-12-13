/**
 * Injected simulation clock for accelerated / headless runs.
 *
 * Wall-clock `Date.now()` remains the default for live worlds.
 * Headless runners persist `metadata.simulationClock.nowIso` and advance it
 * by active processing hours so election/legislative deadlines stay coherent.
 */

import { processingIntervalHours, MS_PER_HOUR } from "./timing-cadence";

export type SimulationClockState = {
  /** ISO timestamp treated as "now" for institutional windows */
  nowIso: string;
  /** How the clock is driven */
  mode: "wall" | "injected";
  /** Last tick index when the injected clock was advanced */
  lastTickIndex?: number;
};

export function readSimulationClockFromMeta(metadata: unknown): SimulationClockState | null {
  if (!metadata || typeof metadata !== "object") return null;
  const raw = (metadata as Record<string, unknown>).simulationClock;
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  if (typeof c.nowIso !== "string" || !Number.isFinite(Date.parse(c.nowIso))) return null;
  return {
    nowIso: c.nowIso,
    mode: c.mode === "injected" ? "injected" : "wall",
    lastTickIndex: typeof c.lastTickIndex === "number" ? c.lastTickIndex : undefined,
  };
}

/** Resolve "now" for competitive timing checks. */
export function resolveSimulationNow(metadata: unknown, wallNow: Date = new Date()): Date {
  const clock = readSimulationClockFromMeta(metadata);
  if (clock?.mode === "injected") {
    return new Date(clock.nowIso);
  }
  return wallNow;
}

/**
 * Advance an injected clock by the active real hours implied by N processing ticks.
 * Pure — caller persists the result onto world metadata.
 */
export function advanceInjectedClock(
  prior: SimulationClockState | null | undefined,
  opts: { ticksAdvanced: number; tickIndexAfter: number; wallFallback?: Date },
): SimulationClockState {
  const baseMs = prior?.nowIso
    ? Date.parse(prior.nowIso)
    : (opts.wallFallback ?? new Date()).getTime();
  const hours = Math.max(0, opts.ticksAdvanced) * processingIntervalHours();
  const nextMs = baseMs + hours * MS_PER_HOUR;
  return {
    nowIso: new Date(nextMs).toISOString(),
    mode: "injected",
    lastTickIndex: opts.tickIndexAfter,
  };
}

export function ensureInjectedClock(
  metadata: unknown,
  startIso?: string,
): Record<string, unknown> {
  const base =
    metadata && typeof metadata === "object" ? { ...(metadata as Record<string, unknown>) } : {};
  const existing = readSimulationClockFromMeta(base);
  if (existing?.mode === "injected") return base;
  base.simulationClock = {
    nowIso: startIso ?? new Date().toISOString(),
    mode: "injected",
    lastTickIndex: 0,
  } satisfies SimulationClockState;
  return base;
}
