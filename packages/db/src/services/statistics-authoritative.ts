import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Database } from "../index";
import { statisticObservations, worldState } from "../schema";
import economyBaseline from "@lorsain/content/economy/terena-2028";
import { CURRENCY_MACRO_UNIT, CURRENCY_UNIT } from "@lorsain/content/world-config";
import {
  deriveServiceOutcomes,
  economyRuntimeFromScenario,
  loadCanonicalEconomyScenario,
  makeSeededRng,
  parseEconomyRuntime,
  processEconomyMonth,
  type EconomyRuntime,
  type ServiceOutcomes,
} from "@lorsain/sim-core/economy";

/**
 * Observation provenance (`source` column):
 * - `canonical_baseline` — scenario start snapshot
 * - `scenario_history` — modeled pre-launch estimates (retained permanently)
 * - `simulation` — live multiplayer monthly advances
 */
const SCENARIO_HISTORY_SOURCE = "scenario_history";
const SCENARIO_HISTORY_MONTHS = 36;

const NATIONAL_INDICATORS: Array<{
  indicator: string;
  label: string;
  unit: string;
  read: (runtime: EconomyRuntime) => number;
}> = [
  {
    indicator: "output",
    label: "Economic output index",
    unit: "index",
    read: (r) => r.national.outputIndex,
  },
  {
    indicator: "employment",
    label: "Employment index",
    unit: "index",
    read: (r) => r.national.employmentIndex,
  },
  {
    indicator: "price",
    label: "Price level index",
    unit: "index",
    read: (r) => r.national.priceIndex,
  },
  {
    indicator: "real_wage",
    label: "Real wages index",
    unit: "index",
    read: (r) => r.national.realWageIndex,
  },
  {
    indicator: "housing",
    label: "Housing cost index",
    unit: "index",
    read: (r) => r.national.housingIndex,
  },
  {
    indicator: "confidence",
    label: "Confidence index",
    unit: "index",
    read: (r) => r.national.confidenceIndex,
  },
  {
    indicator: "fiscal_pressure",
    label: "Fiscal pressure",
    unit: "index",
    read: (r) => r.national.fiscalPressure,
  },
];

const SERVICE_INDICATORS: Array<{
  indicator: string;
  label: string;
  unit: string;
  read: (s: ServiceOutcomes) => number;
}> = [
  {
    indicator: "healthcare_access",
    label: "Healthcare access",
    unit: "index",
    read: (s) => s.healthcareAccess,
  },
  {
    indicator: "education_quality",
    label: "Education quality",
    unit: "index",
    read: (s) => s.educationQuality,
  },
  {
    indicator: "public_safety",
    label: "Public safety",
    unit: "index",
    read: (s) => s.publicSafety,
  },
  {
    indicator: "crime",
    label: "Crime index",
    unit: "index",
    read: (s) => s.crimeIndex,
  },
  {
    indicator: "environmental_quality",
    label: "Environmental quality",
    unit: "index",
    read: (s) => s.environmentalQuality,
  },
  {
    indicator: "social_cohesion",
    label: "Social cohesion",
    unit: "index",
    read: (s) => s.socialCohesion,
  },
  {
    indicator: "life_satisfaction",
    label: "Life satisfaction",
    unit: "index",
    read: (s) => s.lifeSatisfaction,
  },
];

function readMeta(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" ? { ...(raw as Record<string, unknown>) } : {};
}

function scenario() {
  return loadCanonicalEconomyScenario(economyBaseline);
}

function ensureRuntime(meta: Record<string, unknown>): EconomyRuntime {
  const parsed = parseEconomyRuntime(meta.economyRuntime);
  if (typeof parsed === "string") {
    return economyRuntimeFromScenario(scenario());
  }
  if (!parsed.lastMonthProcessed && parsed.history.length === 0) {
    return economyRuntimeFromScenario(scenario());
  }
  return parsed;
}

type ObservationRow = {
  indicator: string;
  label: string;
  unit: string;
  geographyLevel: string;
  geographyId: string;
  gameDate: string;
  tickIndex: string;
  value: string;
  source: string;
};

/** Fictional Terena 2028 baselines — documented in STATISTICS_INDICATOR_REGISTRY.md */
/** Canonical population matches geography (72M), not the earlier 48.2M stats-only figure. */
const BASELINE = {
  gdpBillion: 1840,
  populationMillions: 72.0,
  unemploymentPct: 5.8,
  inflationYoYPct: 2.4,
  /** 1840e9 / 72e6 ≈ 25556 marks */
  gdpPerCapita: 25_556,
  householdIncome: 42_500,
  povertyRatePct: 11.2,
  govRevenueBillion: 620,
  govExpenditureBillion: 648,
  debtBillion: 1120,
  birthRatePerThousand: 11.4,
  deathRatePerThousand: 8.9,
  netMigrationThousands: 95,
  violentCrimePer100k: 780,
  propertyCrimePer100k: 2100,
  homicidePer100k: 1.6,
  incarcerationPer100k: 118,
  lifeExpectancyYears: 81.2,
  tertiaryAttainmentPct: 41,
  housingAffordabilityRatio: 5.4,
  carbonMt: 312,
};

function deriveRealisticNational(runtime: EconomyRuntime, services: ServiceOutcomes) {
  const n = runtime.national;
  const months = Math.max(0, runtime.cycle.monthsElapsed);
  const prior = runtime.history.length >= 13 ? runtime.history[runtime.history.length - 13] : null;
  const gdp = BASELINE.gdpBillion * (n.outputIndex / 100);
  const gdpGrowthYoY = prior
    ? ((n.outputIndex / prior.outputIndex) - 1) * 100
    : (n.outputIndex - 100) * 0.35;
  const unemployment = Math.max(
    2.5,
    Math.min(18, BASELINE.unemploymentPct - (n.employmentIndex - 100) * 0.22),
  );
  const inflationYoY = prior
    ? ((n.priceIndex / prior.priceIndex) - 1) * 100
    : BASELINE.inflationYoYPct + (n.priceIndex - 100) * 0.15;
  const population =
    BASELINE.populationMillions *
    (1 + (BASELINE.birthRatePerThousand - BASELINE.deathRatePerThousand) / 1000 / 12) **
      months *
    (1 + BASELINE.netMigrationThousands / 1_000_000 / 12) ** months;
  const gdpPerCapita = (gdp * 1_000_000_000) / (population * 1_000_000);
  const householdIncome = BASELINE.householdIncome * (n.realWageIndex / 100);
  const poverty = Math.max(
    4,
    Math.min(28, BASELINE.povertyRatePct - (n.realWageIndex - 100) * 0.18 + (unemployment - BASELINE.unemploymentPct) * 0.35),
  );
  const revenue = BASELINE.govRevenueBillion * (n.outputIndex / 100) * (1 + n.fiscalPressure * 0.08);
  const expenditure =
    BASELINE.govExpenditureBillion * (1 + n.fiscalPressure * 0.22) * (n.outputIndex / 100) ** 0.4;
  const balance = revenue - expenditure;
  const debt =
    BASELINE.debtBillion * (1 + 0.002 * months) + Math.max(0, -balance) * (months / 12);
  const violentCrime = Math.max(
    200,
    BASELINE.violentCrimePer100k * (services.crimeIndex / 100) * (1 + (unemployment - 5.8) * 0.04),
  );
  const propertyCrime = Math.max(
    500,
    BASELINE.propertyCrimePer100k * (services.crimeIndex / 100) * (1 + (100 - n.confidenceIndex) * 0.01),
  );
  const homicide = Math.max(0.4, BASELINE.homicidePer100k * (services.crimeIndex / 100));
  const incarceration = Math.max(
    40,
    BASELINE.incarcerationPer100k * (0.85 + services.publicSafety / 200),
  );
  const lifeExpectancy =
    BASELINE.lifeExpectancyYears +
    (services.healthcareAccess - 100) * 0.04 +
    (n.realWageIndex - 100) * 0.02;
  const tertiary = Math.max(
    20,
    Math.min(70, BASELINE.tertiaryAttainmentPct + (services.educationQuality - 100) * 0.25),
  );
  const housingAfford =
    BASELINE.housingAffordabilityRatio *
    (n.housingIndex / 100) /
    Math.max(0.7, n.realWageIndex / 100);
  const carbon = BASELINE.carbonMt * (n.outputIndex / 100) * (1 - (services.environmentalQuality - 100) * 0.004);

  return [
    { indicator: "gdp", label: "Gross domestic product", unit: CURRENCY_MACRO_UNIT, value: gdp },
    { indicator: "gdp_growth", label: "Real GDP growth", unit: "percent a year", value: gdpGrowthYoY },
    { indicator: "unemployment_rate", label: "Unemployment rate", unit: "percent", value: unemployment },
    { indicator: "inflation_rate", label: "Consumer price inflation", unit: "percent a year", value: inflationYoY },
    { indicator: "gdp_per_capita", label: "GDP per capita", unit: CURRENCY_UNIT, value: gdpPerCapita },
    { indicator: "household_income", label: "Median household income", unit: CURRENCY_UNIT, value: householdIncome },
    { indicator: "poverty_rate", label: "Poverty rate", unit: "percent", value: poverty },
    { indicator: "gov_revenue", label: "Government revenue", unit: CURRENCY_MACRO_UNIT, value: revenue },
    { indicator: "gov_expenditure", label: "Government expenditure", unit: CURRENCY_MACRO_UNIT, value: expenditure },
    { indicator: "budget_balance", label: "Budget balance", unit: CURRENCY_MACRO_UNIT, value: balance },
    { indicator: "national_debt", label: "National debt", unit: CURRENCY_MACRO_UNIT, value: debt },
    { indicator: "population", label: "Population", unit: "millions of people", value: population },
    {
      indicator: "population_growth",
      label: "Population growth",
      unit: "percent a year",
      value:
        (BASELINE.birthRatePerThousand - BASELINE.deathRatePerThousand) / 10 +
        BASELINE.netMigrationThousands / population / 100,
    },
    { indicator: "birth_rate", label: "Birth rate", unit: "per 1,000 residents", value: BASELINE.birthRatePerThousand },
    { indicator: "death_rate", label: "Death rate", unit: "per 1,000 residents", value: BASELINE.deathRatePerThousand },
    {
      indicator: "net_migration",
      label: "Net migration",
      unit: "people a year",
      value: BASELINE.netMigrationThousands * 1000,
    },
    { indicator: "violent_crime_rate", label: "Violent crime rate", unit: "per 100,000 residents", value: violentCrime },
    { indicator: "property_crime_rate", label: "Property crime rate", unit: "per 100,000 residents", value: propertyCrime },
    { indicator: "homicide_rate", label: "Homicide rate", unit: "per 100,000 residents", value: homicide },
    { indicator: "incarceration_rate", label: "Incarceration rate", unit: "per 100,000 residents", value: incarceration },
    { indicator: "life_expectancy", label: "Life expectancy", unit: "years", value: lifeExpectancy },
    { indicator: "educational_attainment", label: "Tertiary educational attainment", unit: "percent", value: tertiary },
    { indicator: "housing_affordability", label: "Housing affordability", unit: "price to income ratio", value: housingAfford },
    { indicator: "carbon_emissions", label: "Carbon emissions", unit: "megatonnes", value: carbon },
    { indicator: "institutional_trust", label: "Institutional trust", unit: "index", value: services.socialCohesion },
  ];
}

function buildObservationRows(opts: {
  runtime: EconomyRuntime;
  services: ServiceOutcomes;
  gameDate: string;
  tickIndex: number;
  source: string;
}): ObservationRow[] {
  const { runtime, services, gameDate, tickIndex, source } = opts;
  const tick = String(tickIndex);
  const rows: ObservationRow[] = [];
  const push = (
    indicator: string,
    label: string,
    unit: string,
    value: number,
    geographyLevel = "national",
    geographyId = "TER",
  ) => {
    rows.push({
      indicator,
      label,
      unit,
      geographyLevel,
      geographyId,
      gameDate,
      tickIndex: tick,
      value: String(Number(value.toFixed(4))),
      source,
    });
  };

  for (const ind of NATIONAL_INDICATORS) {
    push(ind.indicator, ind.label, ind.unit, ind.read(runtime));
  }
  for (const ind of SERVICE_INDICATORS) {
    push(ind.indicator, ind.label, ind.unit, ind.read(services));
  }
  for (const ind of deriveRealisticNational(runtime, services)) {
    push(ind.indicator, ind.label, ind.unit, ind.value);
  }

  for (const [provinceId, province] of Object.entries(runtime.provinces)) {
    push("conditions", "Provincial conditions", "index", province.conditionsIndex, "province", provinceId);
    push("employment", "Provincial employment", "index", province.employmentIndex, "province", provinceId);
    push("housing", "Provincial housing", "index", province.housingIndex, "province", provinceId);
    const unemp = Math.max(
      2.5,
      Math.min(22, BASELINE.unemploymentPct - (province.employmentIndex - 100) * 0.22),
    );
    push("unemployment_rate", "Provincial unemployment rate", "percent", unemp, "province", provinceId);
    const gdpShare = (BASELINE.gdpBillion * (province.conditionsIndex / 100)) / 21;
    push(
      "gdp",
      "Provincial economic output (scaled share)",
      CURRENCY_MACRO_UNIT,
      gdpShare,
      "province",
      provinceId,
    );
  }

  for (const [sectorId, sector] of Object.entries(runtime.sectors)) {
    push(
      "conditions",
      `Sector conditions (${sectorId})`,
      "index",
      sector.conditionsIndex,
      "sector",
      sectorId,
    );
  }

  return rows;
}

function addGameMonths(iso: string, delta: number): string {
  const parts = iso.split("-").map(Number);
  const y = parts[0] ?? 2028;
  const m = parts[1] ?? 1;
  const total = y * 12 + (m - 1) + delta;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}-01`;
}

/** Blend count for terminal reconciliation toward the playable baseline. */
const HISTORY_BLEND_MONTHS = 6;

/**
 * Pure helper: linearly blend scenario-history values toward a terminal target
 * over the last `blendMonths` points so the playable start is continuous.
 */
export function blendHistoryTowardTerminal(
  points: Array<{ gameDate: string; value: number }>,
  terminalValue: number,
  blendMonths = HISTORY_BLEND_MONTHS,
): Array<{ gameDate: string; value: number }> {
  if (!points.length) return points;
  const n = points.length;
  const start = Math.max(0, n - blendMonths);
  return points.map((p, i) => {
    if (i < start) return p;
    const t = (i - start + 1) / (n - start);
    const value = p.value * (1 - t) + terminalValue * t;
    return { gameDate: p.gameDate, value: Number(value.toFixed(4)) };
  });
}

/**
 * Seed ~36 months of modeled pre-launch chart history via processEconomyMonth.
 * Retained permanently and labeled `scenario_history` (not live multiplayer events).
 * Does not mutate world economyRuntime or calendar ticks.
 *
 * Terminal reconciliation: the last HISTORY_BLEND_MONTHS are blended toward the
 * canonical playable baseline so charts do not jump at scenario start. The
 * authoritative start remains `canonical_baseline` / live economyRuntime.
 */
export async function ensureScenarioHistoryCharts(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { seeded: 0 };

  const existing = await db
    .select({ id: statisticObservations.id })
    .from(statisticObservations)
    .where(
      and(
        eq(statisticObservations.source, SCENARIO_HISTORY_SOURCE),
        eq(statisticObservations.indicator, "gdp_growth"),
        eq(statisticObservations.geographyLevel, "national"),
      ),
    )
    .limit(1);

  let seeded = 0;
  if (!existing[0]) {
    const startDate = addGameMonths(ws.gameDate, -(SCENARIO_HISTORY_MONTHS + 1));
    const scen = scenario();
    let runtime = economyRuntimeFromScenario(scen);
    let gameDate = startDate;
    const allRows: ObservationRow[] = [];

    for (let t = 1; t <= SCENARIO_HISTORY_MONTHS; t++) {
      gameDate = addGameMonths(gameDate, 1);
      const rng = makeSeededRng(`scenario-history:${ws.id}:${t}`);
      const step = processEconomyMonth({
        runtime,
        scenario: scen,
        gameDate,
        rng,
        pendingPolicy: [],
        policyState: {},
      });
      runtime = step.runtime;
      const rows = buildObservationRows({
        runtime,
        services: step.services,
        gameDate,
        tickIndex: -t,
        source: SCENARIO_HISTORY_SOURCE,
      });
      allRows.push(...rows);
    }

    if (allRows.length) {
      const CHUNK = 400;
      for (let i = 0; i < allRows.length; i += CHUNK) {
        await db.insert(statisticObservations).values(allRows.slice(i, i + CHUNK)).onConflictDoNothing();
      }
      seeded = allRows.length;
    }
  }

  await reconcileScenarioHistoryTerminal(db);
  return { seeded };
}

/**
 * Additive repair: rewrite only `scenario_history` national observations in the
 * final blend window so they converge on the playable baseline values.
 * Never mutates `simulation` or player-generated outcomes.
 */
export async function reconcileScenarioHistoryTerminal(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { updated: 0 };

  const meta = readMeta(ws.metadata);
  const runtime = ensureRuntime(meta);
  const policyState = (meta.policyState ?? {}) as Record<string, number>;
  const services = deriveServiceOutcomes(runtime.national, policyState);
  const targetRows = buildObservationRows({
    runtime,
    services,
    gameDate: ws.gameDate,
    tickIndex: Number(ws.tickIndex),
    source: "canonical_baseline",
  }).filter((r) => r.geographyLevel === "national" && r.geographyId === "TER");

  const targetByIndicator = new Map(targetRows.map((r) => [r.indicator, Number(r.value)]));
  const blendStart = addGameMonths(ws.gameDate, -HISTORY_BLEND_MONTHS);

  const history = await db
    .select()
    .from(statisticObservations)
    .where(
      and(
        eq(statisticObservations.source, SCENARIO_HISTORY_SOURCE),
        eq(statisticObservations.geographyLevel, "national"),
        eq(statisticObservations.geographyId, "TER"),
      ),
    )
    .orderBy(asc(statisticObservations.gameDate), asc(statisticObservations.tickIndex));

  const byIndicator = new Map<string, typeof history>();
  for (const row of history) {
    if (row.gameDate < blendStart || row.gameDate >= ws.gameDate) continue;
    const list = byIndicator.get(row.indicator) ?? [];
    list.push(row);
    byIndicator.set(row.indicator, list);
  }

  let updated = 0;
  for (const [indicator, rows] of byIndicator) {
    const terminal = targetByIndicator.get(indicator);
    if (terminal == null || !Number.isFinite(terminal)) continue;
    const blended = blendHistoryTowardTerminal(
      rows.map((r) => ({ gameDate: r.gameDate, value: Number(r.value) })),
      terminal,
    );
    for (let i = 0; i < rows.length; i++) {
      const next = blended[i]!;
      const row = rows[i]!;
      if (Math.abs(Number(row.value) - next.value) < 1e-6) continue;
      await db
        .update(statisticObservations)
        .set({ value: String(next.value) })
        .where(eq(statisticObservations.id, row.id));
      updated += 1;
    }
  }
  return { updated };
}

/** Seed baseline observations once for the current game date if none exist. */
export async function ensureBaselineStatistics(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { seeded: 0 };

  const existing = await db
    .select({ id: statisticObservations.id })
    .from(statisticObservations)
    .where(
      and(
        eq(statisticObservations.gameDate, ws.gameDate),
        eq(statisticObservations.geographyLevel, "national"),
        eq(statisticObservations.source, "canonical_baseline"),
      ),
    )
    .limit(1);
  let seeded = 0;
  if (!existing[0]) {
    const meta = readMeta(ws.metadata);
    const runtime = ensureRuntime(meta);
    const policyState = (meta.policyState ?? {}) as Record<string, number>;
    const services = deriveServiceOutcomes(runtime.national, policyState);
    const rows = buildObservationRows({
      runtime,
      services,
      gameDate: ws.gameDate,
      tickIndex: Number(ws.tickIndex),
      source: "canonical_baseline",
    });

    await db.transaction(async (tx) => {
      if (rows.length) {
        await tx.insert(statisticObservations).values(rows).onConflictDoNothing();
      }
      const nextMeta = {
        ...meta,
        economyRuntime: runtime,
        lastStatisticsTick: Number(ws.tickIndex),
      };
      await tx.update(worldState).set({ metadata: nextMeta }).where(eq(worldState.id, ws.id));
    });
    seeded = rows.length;
  }

  // Migrate stored unit labels if an older baseline used generic "currency units".
  await db
    .update(statisticObservations)
    .set({ unit: CURRENCY_MACRO_UNIT })
    .where(eq(statisticObservations.unit, "billion currency units"));
  await db
    .update(statisticObservations)
    .set({ unit: CURRENCY_UNIT })
    .where(eq(statisticObservations.unit, "currency units"));

  await ensureScenarioHistoryCharts(db);
  return { seeded };
}

/**
 * Advance economy + write all observations for this tick in one transaction.
 * Never sets lastStatisticsTick unless the full observation set commits.
 * Clears pendingStatisticsTick only after a successful write.
 */
export async function advanceStatisticsForTick(db: Database, tickIndex: number, gameDate: string) {
  const already = await db
    .select({ id: statisticObservations.id })
    .from(statisticObservations)
    .where(
      and(
        eq(statisticObservations.tickIndex, String(tickIndex)),
        eq(statisticObservations.source, "simulation"),
      ),
    )
    .limit(1);
  if (already[0]) {
    // Clear pending ledger if observations already exist.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select id from world_state limit 1 for update`);
      const [ws] = await tx.select().from(worldState).limit(1);
      if (!ws) return;
      const meta = readMeta(ws.metadata);
      if (meta.pendingStatisticsTick === tickIndex || Number(meta.pendingStatisticsTick) === tickIndex) {
        delete meta.pendingStatisticsTick;
        delete meta.pendingStatisticsGameDate;
        meta.lastStatisticsTick = tickIndex;
        await tx.update(worldState).set({ metadata: meta }).where(eq(worldState.id, ws.id));
      }
    });
    return { advanced: false as const, reason: "already" };
  }

  return db.transaction(async (tx) => {
    await tx.execute(sql`select id from world_state limit 1 for update`);
    const [ws] = await tx.select().from(worldState).limit(1);
    if (!ws) return { advanced: false as const, reason: "no_world" };

    const meta = readMeta(ws.metadata);
    if (meta.paused === true) {
      return { advanced: false as const, reason: "paused" };
    }

    let runtime = ensureRuntime(meta);
    const policyState = (meta.policyState ?? {}) as Record<string, number>;
    const pendingRaw = Array.isArray(meta.pendingEconomyPolicy)
      ? (meta.pendingEconomyPolicy as Array<{
          sourceId: string;
          policyItems: Array<{
            issueId: string;
            provisionId?: string;
            optionId?: string;
            direction: number;
            magnitude: number;
            fiscalImpact: number | null;
          }>;
        }>)
      : [];
    const worldId = String(ws.id);
    const rng = makeSeededRng(`${worldId}:${tickIndex}`);
    const result = processEconomyMonth({
      runtime,
      scenario: scenario(),
      gameDate,
      rng,
      pendingPolicy: pendingRaw.map((p) => ({
        sourceId: p.sourceId,
        policyItems: p.policyItems,
      })),
      policyState,
    });
    runtime = result.runtime;
    const rows = buildObservationRows({
      runtime,
      services: result.services,
      gameDate,
      tickIndex,
      source: "simulation",
    });

    await tx.insert(statisticObservations).values(rows);
    const nextMeta: Record<string, unknown> = {
      ...meta,
      economyRuntime: runtime,
      lastStatisticsTick: tickIndex,
      serviceOutcomes: result.services,
      pendingEconomyPolicy: [],
    };
    delete nextMeta.pendingStatisticsTick;
    delete nextMeta.pendingStatisticsGameDate;
    await tx.update(worldState).set({ metadata: nextMeta }).where(eq(worldState.id, ws.id));
    return { advanced: true as const, written: rows.length };
  });
}

/** Complete any interrupted monthly observation write before further ticks proceed. */
export async function recoverPendingStatistics(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { recovered: 0 };
  const meta = readMeta(ws.metadata);
  const pendingTick = meta.pendingStatisticsTick;
  const pendingDate = meta.pendingStatisticsGameDate;
  if (pendingTick == null || typeof pendingDate !== "string") return { recovered: 0 };
  const tick = Number(pendingTick);
  if (!Number.isFinite(tick)) return { recovered: 0 };
  const result = await advanceStatisticsForTick(db, tick, pendingDate);
  return { recovered: result.advanced ? 1 : 0, detail: result };
}

export async function latestNationalStatistics(db: Database) {
  await ensureBaselineStatistics(db);
  const rows = await db
    .select()
    .from(statisticObservations)
    .where(
      and(
        eq(statisticObservations.geographyLevel, "national"),
        eq(statisticObservations.geographyId, "TER"),
      ),
    )
    .orderBy(desc(statisticObservations.gameDate), desc(statisticObservations.createdAt))
    .limit(200);

  const seen = new Set<string>();
  const observations = [];
  for (const row of rows) {
    if (seen.has(row.indicator)) continue;
    seen.add(row.indicator);
    observations.push({
      indicator: row.indicator,
      label: row.label,
      value: Number(row.value),
      unit: row.unit,
      gameDate: row.gameDate,
    });
  }
  return observations;
}

export async function statisticsSeries(
  db: Database,
  opts: {
    geographyLevel?: string;
    geographyId?: string;
    indicators?: string[];
    limit?: number;
  } = {},
) {
  await ensureBaselineStatistics(db);
  const geographyLevel = opts.geographyLevel ?? "national";
  const geographyId = opts.geographyId ?? "TER";
  const limit = Math.min(opts.limit ?? 360, 720);

  const rows = await db
    .select()
    .from(statisticObservations)
    .where(
      and(
        eq(statisticObservations.geographyLevel, geographyLevel),
        eq(statisticObservations.geographyId, geographyId),
      ),
    )
    .orderBy(asc(statisticObservations.gameDate), asc(statisticObservations.tickIndex))
    .limit(limit * 20);

  const wanted = opts.indicators?.length ? new Set(opts.indicators) : null;
  const byIndicator = new Map<
    string,
    Array<{ gameDate: string; tickIndex: number; value: number; source: string }>
  >();
  for (const row of rows) {
    if (wanted && !wanted.has(row.indicator)) continue;
    const list = byIndicator.get(row.indicator) ?? [];
    list.push({
      gameDate: row.gameDate,
      tickIndex: Number(row.tickIndex),
      value: Number(row.value),
      source: row.source,
    });
    byIndicator.set(row.indicator, list);
  }

  const [ws] = await db.select({ gameDate: worldState.gameDate }).from(worldState).limit(1);

  return {
    geographyLevel,
    geographyId,
    scenarioStartDate: ws?.gameDate ?? null,
    series: Object.fromEntries(
      [...byIndicator.entries()].map(([indicator, points]) => [
        indicator,
        points.slice(-limit),
      ]),
    ),
  };
}

export async function listStatisticGeographies(db: Database) {
  await ensureBaselineStatistics(db);
  const rows = await db
    .select({
      geographyLevel: statisticObservations.geographyLevel,
      geographyId: statisticObservations.geographyId,
    })
    .from(statisticObservations)
    .groupBy(statisticObservations.geographyLevel, statisticObservations.geographyId)
    .orderBy(statisticObservations.geographyLevel, statisticObservations.geographyId);

  return rows;
}

/** Offline / test helper: run N months through production processEconomyMonth. */
export function simulateEconomyMonthsOffline(opts: {
  worldId: string;
  months: number;
  startDate?: string;
}) {
  const scen = scenario();
  let runtime = economyRuntimeFromScenario(scen);
  let gameDate = opts.startDate ?? scen.asOf;
  const history: Array<{
    gameDate: string;
    tickIndex: number;
    national: EconomyRuntime["national"];
    services: ServiceOutcomes;
  }> = [];

  for (let t = 1; t <= opts.months; t++) {
    const parts = gameDate.split("-").map(Number);
    const y = parts[0] ?? 2028;
    const m = parts[1] ?? 1;
    const nm = m === 12 ? 1 : m + 1;
    const ny = m === 12 ? y + 1 : y;
    gameDate = `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}-01`;
    const rng = makeSeededRng(`${opts.worldId}:${t}`);
    const step = processEconomyMonth({
      runtime,
      scenario: scen,
      gameDate,
      rng,
      pendingPolicy: [],
      policyState: {},
    });
    runtime = step.runtime;
    history.push({
      gameDate,
      tickIndex: t,
      national: { ...runtime.national },
      services: step.services,
    });
  }

  return { runtime, history, scenario: scen };
}
