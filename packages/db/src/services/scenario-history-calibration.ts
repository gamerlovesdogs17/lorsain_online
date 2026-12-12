/**
 * Calibrated pre-launch statistical history.
 *
 * Instead of unconstrained forward simulation (which drifts from the playable
 * baseline) or independent terminal blending of indicators (which can invent
 * contradictory trends), history is generated from a single economy-runtime
 * trajectory that:
 *   1. Starts from indices projected backward along canonical annual trends
 *   2. Progresses smoothly toward the authoritative playable terminal runtime
 *   3. Applies deterministic cyclical variation that damps to zero at the end
 *   4. Derives every indicator from the same runtime each month (coherence)
 *
 * Version bumps force an idempotent rewrite of `scenario_history` only.
 */
import type {
  EconomyRuntime,
  NationalEconomyIndices,
  RegionalEconomyIndices,
  SectorEconomyIndices,
} from "@lorsain/sim-core/economy";
import { deriveServiceOutcomes } from "@lorsain/sim-core/economy";

/** Bump when history generation methodology changes (forces idempotent rewrite). */
export const SCENARIO_HISTORY_CALIBRATION_VERSION = 4;
export const SCENARIO_HISTORY_MONTHS_DEFAULT = 36;

export type AnnualTrend = {
  output: number;
  employment: number;
  prices: number;
  realWages: number;
  housing: number;
};

/**
 * Canonical national_annual_trend values are **index points per year**
 * (matching processEconomyMonth: target = start + trend * years), not fractions.
 */
export function projectNationalBackward(
  terminal: NationalEconomyIndices,
  annualTrend: AnnualTrend,
  monthsBack: number,
): NationalEconomyIndices {
  const years = Math.max(0, monthsBack) / 12;
  const back = (value: number, annualPoints: number) => value - annualPoints * years;
  return {
    outputIndex: back(terminal.outputIndex, annualTrend.output),
    employmentIndex: back(terminal.employmentIndex, annualTrend.employment),
    priceIndex: back(terminal.priceIndex, annualTrend.prices),
    realWageIndex: back(terminal.realWageIndex, annualTrend.realWages),
    housingIndex: back(terminal.housingIndex, annualTrend.housing),
    confidenceIndex: terminal.confidenceIndex - 0.15 * years,
    fiscalPressure: Math.min(0.85, Math.max(0.05, terminal.fiscalPressure + 0.005 * years)),
  };
}

function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

function mixIndex(early: number, terminal: number, u: number, cycle: number, amp: number): number {
  const damp = (1 - u) * (1 - u);
  return early * (1 - u) + terminal * u + amp * cycle * damp * terminal;
}

export function calibratedNationalAtProgress(
  early: NationalEconomyIndices,
  terminal: NationalEconomyIndices,
  progress: number,
  cycle: number,
): NationalEconomyIndices {
  const u = smoothstep(progress);
  return {
    outputIndex: mixIndex(early.outputIndex, terminal.outputIndex, u, cycle, 0.018),
    employmentIndex: mixIndex(early.employmentIndex, terminal.employmentIndex, u, cycle * 0.85, 0.012),
    priceIndex: mixIndex(early.priceIndex, terminal.priceIndex, u, cycle * 0.6, 0.01),
    realWageIndex: mixIndex(early.realWageIndex, terminal.realWageIndex, u, cycle * 0.7, 0.01),
    housingIndex: mixIndex(early.housingIndex, terminal.housingIndex, u, cycle * -0.5, 0.014),
    confidenceIndex: mixIndex(early.confidenceIndex, terminal.confidenceIndex, u, cycle * 0.9, 0.02),
    fiscalPressure: mixIndex(early.fiscalPressure, terminal.fiscalPressure, u, cycle * -0.4, 0.04),
  };
}

function cloneRuntimeShell(terminal: EconomyRuntime): EconomyRuntime {
  return {
    national: { ...terminal.national },
    history: [],
    provinceHistory: {},
    sectorHistory: {},
    provinces: Object.fromEntries(
      Object.entries(terminal.provinces).map(([id, p]) => [id, { ...p }]),
    ),
    sectors: Object.fromEntries(
      Object.entries(terminal.sectors).map(([id, s]) => [id, { ...s }]),
    ),
    laggedEffects: [],
    shocks: [],
    appliedPolicySources: {},
    cycle: {
      phase: terminal.cycle.phase,
      outputMomentum: 0,
      inflationMomentum: 0,
      housingMomentum: 0,
      monthsElapsed: 0,
    },
    lastMonthProcessed: null,
    counters: { nextLaggedEffectId: 1, nextEconomicShockId: 1 },
  };
}

function scaleRegion(
  terminal: RegionalEconomyIndices,
  nationalRatio: number,
  cycle: number,
  damp: number,
): RegionalEconomyIndices {
  const wobble = 1 + 0.01 * cycle * damp;
  return {
    conditionsIndex: terminal.conditionsIndex * nationalRatio * wobble,
    employmentIndex: terminal.employmentIndex * nationalRatio * (1 + 0.008 * cycle * damp),
    housingIndex: terminal.housingIndex * nationalRatio * (1 - 0.006 * cycle * damp),
  };
}

function scaleSector(
  terminal: SectorEconomyIndices,
  nationalRatio: number,
  cycle: number,
  damp: number,
): SectorEconomyIndices {
  return {
    conditionsIndex: terminal.conditionsIndex * nationalRatio * (1 + 0.01 * cycle * damp),
  };
}

export type CalibratedHistoryMonth = {
  monthIndex: number;
  progress: number;
  national: NationalEconomyIndices;
  runtime: EconomyRuntime;
  services: ReturnType<typeof deriveServiceOutcomes>;
};

/**
 * Build N months of calibrated runtimes ending at the playable terminal state.
 * Month N (progress=1) matches terminal national indices within floating error;
 * cyclical residuals are forced to zero at the final month.
 */
export function buildCalibratedHistoryMonths(opts: {
  terminal: EconomyRuntime;
  annualTrend: AnnualTrend;
  months?: number;
  seed: string;
  policyState?: Record<string, number>;
}): CalibratedHistoryMonth[] {
  const months = opts.months ?? SCENARIO_HISTORY_MONTHS_DEFAULT;
  const early = projectNationalBackward(opts.terminal.national, opts.annualTrend, months);
  const out: CalibratedHistoryMonth[] = [];
  const seedMix = Array.from(opts.seed).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  // Rolling national history so YoY growth is path-coherent (not vs bare 100).
  const rollingHistory: Array<NationalEconomyIndices & { date: string }> = [];
  // Seed 12 synthetic prior months before the visible series for YoY windows.
  for (let p = -12; p <= 0; p++) {
    const progress = Math.max(0, p) / months;
    const national = calibratedNationalAtProgress(early, opts.terminal.national, progress, 0);
    rollingHistory.push({ ...national, date: `prior:${p}` });
  }

  for (let i = 1; i <= months; i++) {
    const progress = i / months;
    // Deterministic cyclical residual from month index + seed (no RNG object).
    const phaseCycle =
      i === months
        ? 0
        : Math.sin(i * 0.47 + (seedMix % 97) * 0.031) *
          (0.55 + (0.45 * ((i * 17 + seedMix) % 10)) / 10);
    let national = calibratedNationalAtProgress(
      early,
      opts.terminal.national,
      progress,
      phaseCycle,
    );
    // Pin exact terminal on the final pre-start month for continuity diagnostics.
    if (i === months) national = { ...opts.terminal.national };

    const runtime = cloneRuntimeShell(opts.terminal);
    runtime.national = national;
    runtime.history = rollingHistory.map((h) => ({ ...h }));
    runtime.cycle.monthsElapsed = i;
    runtime.cycle.phase = opts.terminal.cycle.phase + progress * 0.4;
    const nationalRatio = national.outputIndex / Math.max(1e-6, opts.terminal.national.outputIndex);
    const damp = (1 - progress) * (1 - progress);
    for (const [id, p] of Object.entries(opts.terminal.provinces)) {
      runtime.provinces[id] =
        i === months ? { ...p } : scaleRegion(p, nationalRatio, phaseCycle, damp);
    }
    for (const [id, s] of Object.entries(opts.terminal.sectors)) {
      runtime.sectors[id] =
        i === months ? { ...s } : scaleSector(s, nationalRatio, phaseCycle, damp);
    }
    const services = deriveServiceOutcomes(runtime.national, opts.policyState ?? {});
    out.push({
      monthIndex: i,
      progress,
      national: { ...runtime.national },
      runtime,
      services,
    });
    rollingHistory.push({ ...national, date: `m${i}` });
  }
  return out;
}

/** Growth rates between consecutive national points (percent-ish on index). */
export function indexPathGrowthRates(
  points: NationalEconomyIndices[],
): Array<{ output: number; employment: number; prices: number }> {
  const rates: Array<{ output: number; employment: number; prices: number }> = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    rates.push({
      output: ((b.outputIndex - a.outputIndex) / Math.max(1e-6, a.outputIndex)) * 100,
      employment: ((b.employmentIndex - a.employmentIndex) / Math.max(1e-6, a.employmentIndex)) * 100,
      prices: ((b.priceIndex - a.priceIndex) / Math.max(1e-6, a.priceIndex)) * 100,
    });
  }
  return rates;
}
