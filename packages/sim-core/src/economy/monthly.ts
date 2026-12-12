/**
 * Multiplayer-adapted monthly economy step (from original processEconomyMonth).
 * Operates on EconomyRuntime + scenario + pending policy sources (no SimState).
 */
import type { PolicyItem } from "@lorsain/content/legislature";
import { allocateEconomicShockId, allocateLaggedEffectId } from "./state.js";
import {
  HISTORY_MONTHS,
  addIndexDelta,
  clampFiscal,
  clampIndex,
  lagKindForIssue,
  lagMonths,
  policyIndexDelta,
} from "./policy.js";
import type {
  CanonicalEconomyScenario,
  EconomyLagKind,
  EconomyRuntime,
  EconomySectorId,
  NationalEconomyIndices,
} from "./types.js";

export type EconomyRng = { float01: (stream: string) => number };

export type PendingPolicySource = {
  sourceId: string;
  policyItems: PolicyItem[];
  lagKind?: EconomyLagKind;
};

function moveToward(current: number, target: number, rate: number, impulse = 0): number {
  return clampIndex(current + (target - current) * rate + impulse);
}

function enqueuePolicy(
  runtime: EconomyRuntime,
  sourceId: string,
  items: PolicyItem[],
  lagKind: EconomyLagKind,
): void {
  if (runtime.appliedPolicySources[sourceId]) return;
  if (items.length === 0) return;
  const id = allocateLaggedEffectId(runtime);
  const months = lagMonths(lagKind);
  runtime.laggedEffects.push({
    id,
    sourceId,
    remainingMonths: months,
    totalMonths: months,
    lagKind,
    policyItems: items.map((i) => ({
      issueId: i.issueId,
      provisionId: i.provisionId,
      optionId: i.optionId,
      direction: i.direction,
      magnitude: i.magnitude,
      fiscalImpact: i.fiscalImpact,
    })),
    metadata: {},
  });
  runtime.appliedPolicySources[sourceId] = id;
}

function applyLags(runtime: EconomyRuntime): void {
  const next = [];
  for (const effect of runtime.laggedEffects) {
    const slice = 1 / Math.max(1, effect.totalMonths);
    for (const item of effect.policyItems) {
      addIndexDelta(runtime.national, policyIndexDelta(item), slice);
    }
    const remaining = effect.remainingMonths - 1;
    if (remaining > 0) next.push({ ...effect, remainingMonths: remaining });
  }
  runtime.laggedEffects = next;
}

function applyMomentumAndBudget(
  runtime: EconomyRuntime,
  scenario: CanonicalEconomyScenario | null,
  rng: EconomyRng,
): void {
  const n = runtime.national;
  const cycle = runtime.cycle;
  cycle.monthsElapsed += 1;
  cycle.phase = (cycle.phase + (Math.PI * 2) / 78) % (Math.PI * 2);
  const wave = Math.sin(cycle.phase);
  const noise = () => (rng.float01("economy") - 0.5) * 0.18;
  cycle.outputMomentum = Math.max(
    -0.42,
    Math.min(0.42, cycle.outputMomentum * 0.72 + wave * 0.055 + noise()),
  );
  cycle.inflationMomentum = Math.max(
    -0.3,
    Math.min(0.3, cycle.inflationMomentum * 0.76 - wave * 0.025 + noise() * 0.45),
  );
  cycle.housingMomentum = Math.max(
    -0.34,
    Math.min(
      0.34,
      cycle.housingMomentum * 0.8 + Math.sin(cycle.phase - 0.8) * 0.035 + noise() * 0.5,
    ),
  );
  const start = scenario?.national ?? {
    outputIndex: 100,
    employmentIndex: 100,
    priceIndex: 100,
    realWageIndex: 100,
    housingIndex: 100,
    confidenceIndex: 100,
    fiscalPressure: 0.35,
  };
  const trend = scenario?.nationalAnnualTrend ?? {
    output: 0.35,
    employment: 0.2,
    prices: 0.5,
    realWages: 0.2,
    housing: 0.15,
  };
  const years = cycle.monthsElapsed / 12;
  const outputTarget = start.outputIndex + trend.output * years + wave * 1.35;
  n.outputIndex = moveToward(n.outputIndex, outputTarget, 0.035, cycle.outputMomentum);
  const employmentTarget =
    start.employmentIndex + trend.employment * years + (n.outputIndex - start.outputIndex) * 0.42;
  n.employmentIndex = moveToward(
    n.employmentIndex,
    employmentTarget,
    0.045,
    cycle.outputMomentum * 0.32 + noise() * 0.25,
  );
  const priceTarget = start.priceIndex + trend.prices * years - wave * 0.5;
  n.priceIndex = moveToward(n.priceIndex, priceTarget, 0.025, cycle.inflationMomentum);
  const wageTarget =
    start.realWageIndex +
    trend.realWages * years +
    (n.employmentIndex - start.employmentIndex) * 0.24 -
    (n.priceIndex - start.priceIndex) * 0.12;
  n.realWageIndex = moveToward(n.realWageIndex, wageTarget, 0.035, noise() * 0.18);
  const housingTarget =
    start.housingIndex + trend.housing * years + Math.sin(cycle.phase - 0.8) * 1.1;
  n.housingIndex = moveToward(n.housingIndex, housingTarget, 0.028, cycle.housingMomentum);
  const confidenceTarget =
    start.confidenceIndex +
    (n.outputIndex - start.outputIndex) * 0.6 -
    (n.priceIndex - start.priceIndex) * 0.22 -
    (n.fiscalPressure - start.fiscalPressure) * 4;
  n.confidenceIndex = moveToward(n.confidenceIndex, confidenceTarget, 0.08, noise() * 0.45);
  n.confidenceIndex = clampIndex(n.confidenceIndex - (n.fiscalPressure - 0.35) * 0.4);
  n.fiscalPressure = clampFiscal(n.fiscalPressure);
}

function applyShock(
  runtime: EconomyRuntime,
  scenario: CanonicalEconomyScenario | null,
  gameDate: string,
  rng: EconomyRng,
): void {
  const early = gameDate < "2028-03-01";
  const roll = rng.float01("economy");
  let magnitude = (rng.float01("economy") - 0.5) * 0.28;
  let kind = "routine";
  if (!early && roll < 0.035) {
    magnitude = (rng.float01("economy") - 0.5) * 2.2;
    kind = magnitude > 0 ? "expansion" : "contraction";
  }
  const n = runtime.national;
  n.outputIndex = clampIndex(n.outputIndex + magnitude);
  n.employmentIndex = clampIndex(n.employmentIndex + magnitude * 0.45);
  n.confidenceIndex = clampIndex(n.confidenceIndex + magnitude * 0.55);
  n.priceIndex = clampIndex(n.priceIndex + Math.abs(magnitude) * 0.15);
  if (Math.abs(magnitude) >= 0.6) {
    const id = allocateEconomicShockId(runtime);
    const tradeLinked = magnitude < 0 && rng.float01("economy") < 0.55;
    if (tradeLinked) {
      kind = "trade_disruption";
      const tradeSector = runtime.sectors.trade;
      if (tradeSector) {
        tradeSector.conditionsIndex = clampIndex(tradeSector.conditionsIndex + magnitude * 0.35);
      }
    }
    runtime.shocks.push({
      id,
      date: gameDate,
      kind,
      magnitude,
      remainingMonths: 2,
      metadata: tradeLinked ? { sector: "trade" } : {},
    });
  }
  runtime.shocks = runtime.shocks.filter((s) => {
    s.remainingMonths -= 1;
    return s.remainingMonths > 0;
  });
  void scenario;
}

function updateRegions(runtime: EconomyRuntime, scenario: CanonicalEconomyScenario | null): void {
  const n = runtime.national;
  const startNational = scenario?.national ?? {
    outputIndex: 100,
    employmentIndex: 100,
    priceIndex: 100,
    realWageIndex: 100,
    housingIndex: 100,
    confidenceIndex: 100,
    fiscalPressure: 0.35,
  };
  const years = runtime.cycle.monthsElapsed / 12;
  for (const [sectorId, current] of Object.entries(runtime.sectors)) {
    const profile = scenario?.sectors[sectorId as EconomySectorId];
    if (!profile) continue;
    let nationalSignal = n.outputIndex - startNational.outputIndex;
    if (sectorId === "labor") {
      nationalSignal =
        (n.employmentIndex -
          startNational.employmentIndex +
          (n.realWageIndex - startNational.realWageIndex)) /
        2;
    } else if (sectorId === "housing") {
      nationalSignal = n.housingIndex - startNational.housingIndex;
    } else if (sectorId === "trade") {
      nationalSignal =
        (n.outputIndex - startNational.outputIndex) * 0.65 -
        (n.priceIndex - startNational.priceIndex) * 0.25;
    } else if (sectorId === "services") {
      nationalSignal =
        (n.outputIndex - startNational.outputIndex) * 0.45 +
        (n.confidenceIndex - startNational.confidenceIndex) * 0.55;
    }
    const target =
      profile.conditionsIndex +
      nationalSignal * profile.cyclicalSensitivity +
      profile.annualStructuralTrend * years;
    current.conditionsIndex = moveToward(current.conditionsIndex, target, 0.12);
  }

  const provinceIds = scenario
    ? Object.keys(scenario.provinces)
    : Object.keys(runtime.provinces);
  for (const provinceId of provinceIds) {
    const profile = scenario?.provinces[provinceId];
    const current = runtime.provinces[provinceId] ?? {
      conditionsIndex: profile?.starting.conditionsIndex ?? 100,
      employmentIndex: profile?.starting.employmentIndex ?? 100,
      housingIndex: profile?.starting.housingIndex ?? 100,
    };
    if (!profile) {
      current.conditionsIndex = moveToward(current.conditionsIndex, n.outputIndex, 0.08);
      current.employmentIndex = moveToward(current.employmentIndex, n.employmentIndex, 0.08);
      current.housingIndex = moveToward(current.housingIndex, n.housingIndex, 0.08);
      runtime.provinces[provinceId] = current;
      continue;
    }
    const growth =
      (n.outputIndex - startNational.outputIndex) * profile.sensitivity.growth +
      profile.annualStructuralTrend.conditions * years;
    const employment =
      (n.employmentIndex - startNational.employmentIndex) * profile.sensitivity.growth +
      profile.annualStructuralTrend.employment * years;
    const housing =
      (n.housingIndex - startNational.housingIndex) * profile.sensitivity.housing +
      profile.annualStructuralTrend.housing * years;
    current.conditionsIndex = moveToward(
      current.conditionsIndex,
      profile.starting.conditionsIndex + growth,
      0.1,
    );
    current.employmentIndex = moveToward(
      current.employmentIndex,
      profile.starting.employmentIndex + employment,
      0.1,
    );
    current.housingIndex = moveToward(
      current.housingIndex,
      profile.starting.housingIndex + housing,
      0.1,
    );
    runtime.provinces[provinceId] = current;
  }
}

function pushHistory(runtime: EconomyRuntime, gameDate: string): void {
  runtime.history.push({ date: gameDate, ...runtime.national });
  if (runtime.history.length > HISTORY_MONTHS) {
    runtime.history.splice(0, runtime.history.length - HISTORY_MONTHS);
  }
  for (const [id, province] of Object.entries(runtime.provinces)) {
    const list = runtime.provinceHistory[id] ?? [];
    list.push({ date: gameDate, ...province });
    if (list.length > HISTORY_MONTHS) list.splice(0, list.length - HISTORY_MONTHS);
    runtime.provinceHistory[id] = list;
  }
  for (const [id, sector] of Object.entries(runtime.sectors)) {
    const list = runtime.sectorHistory[id] ?? [];
    list.push({ date: gameDate, ...sector });
    if (list.length > HISTORY_MONTHS) list.splice(0, list.length - HISTORY_MONTHS);
    runtime.sectorHistory[id] = list;
  }
  runtime.lastMonthProcessed = gameDate;
}

/** Deterministic social/service outcomes derived from economy + policy pressure. */
export type ServiceOutcomes = {
  healthcareAccess: number;
  educationQuality: number;
  publicSafety: number;
  crimeIndex: number;
  environmentalQuality: number;
  socialCohesion: number;
  lifeSatisfaction: number;
};

export function deriveServiceOutcomes(
  national: NationalEconomyIndices,
  policyState: Record<string, number>,
): ServiceOutcomes {
  const welfare = policyState.welfare_generosity ?? 0;
  const labor = policyState.labor_protection ?? 0;
  const policing = policyState.policing_intensity ?? 0;
  const climate = policyState.climate_ambition ?? 0;
  const healthcareAccess = clampIndex(
    92 + (national.realWageIndex - 100) * 0.35 + welfare * 8 + labor * 3,
  );
  const educationQuality = clampIndex(
    94 + (national.employmentIndex - 100) * 0.25 + welfare * 5,
  );
  const publicSafety = clampIndex(
    96 + policing * 6 - (100 - national.confidenceIndex) * 0.2,
  );
  const crimeIndex = clampIndex(
    100 - (publicSafety - 100) * 0.8 + (100 - national.employmentIndex) * 0.35,
  );
  const environmentalQuality = clampIndex(
    95 + climate * 7 - (national.outputIndex - 100) * 0.12,
  );
  const socialCohesion = clampIndex(
    94 + (national.confidenceIndex - 100) * 0.4 + labor * 3 - Math.abs(welfare) * 1.5,
  );
  const lifeSatisfaction = clampIndex(
    93 +
      (national.realWageIndex - 100) * 0.3 +
      (national.confidenceIndex - 100) * 0.25 -
      (national.fiscalPressure - 0.35) * 8,
  );
  return {
    healthcareAccess,
    educationQuality,
    publicSafety,
    crimeIndex,
    environmentalQuality,
    socialCohesion,
    lifeSatisfaction,
  };
}

export function processEconomyMonth(opts: {
  runtime: EconomyRuntime;
  scenario: CanonicalEconomyScenario | null;
  gameDate: string;
  rng: EconomyRng;
  pendingPolicy: PendingPolicySource[];
  policyState?: Record<string, number>;
}): { runtime: EconomyRuntime; services: ServiceOutcomes } {
  const runtime = opts.runtime;
  for (const src of opts.pendingPolicy) {
    const kind = src.lagKind ?? lagKindForIssue(src.policyItems[0]?.issueId ?? "ISS_REFORM");
    enqueuePolicy(runtime, src.sourceId, src.policyItems, kind);
  }
  applyLags(runtime);
  applyMomentumAndBudget(runtime, opts.scenario, opts.rng);
  applyShock(runtime, opts.scenario, opts.gameDate, opts.rng);
  updateRegions(runtime, opts.scenario);
  pushHistory(runtime, opts.gameDate);
  const services = deriveServiceOutcomes(runtime.national, opts.policyState ?? {});
  return { runtime, services };
}

export function makeSeededRng(seed: string): EconomyRng {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let t = h >>> 0;
  return {
    float01(_stream: string) {
      t += 0x6d2b79f5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    },
  };
}
