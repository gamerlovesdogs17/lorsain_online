import { and, asc, desc, eq } from "drizzle-orm";
import type { Database } from "../index";
import { statisticObservations, worldState } from "../schema";
import economyBaseline from "@lorsain/content/economy/terena-2028";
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

  for (const ind of NATIONAL_INDICATORS) {
    rows.push({
      indicator: ind.indicator,
      label: ind.label,
      unit: ind.unit,
      geographyLevel: "national",
      geographyId: "TER",
      gameDate,
      tickIndex: tick,
      value: String(Number(ind.read(runtime).toFixed(4))),
      source,
    });
  }

  for (const ind of SERVICE_INDICATORS) {
    rows.push({
      indicator: ind.indicator,
      label: ind.label,
      unit: ind.unit,
      geographyLevel: "national",
      geographyId: "TER",
      gameDate,
      tickIndex: tick,
      value: String(Number(ind.read(services).toFixed(4))),
      source,
    });
  }

  for (const [provinceId, province] of Object.entries(runtime.provinces)) {
    rows.push(
      {
        indicator: "conditions",
        label: "Provincial conditions",
        unit: "index",
        geographyLevel: "province",
        geographyId: provinceId,
        gameDate,
        tickIndex: tick,
        value: String(Number(province.conditionsIndex.toFixed(4))),
        source,
      },
      {
        indicator: "employment",
        label: "Provincial employment",
        unit: "index",
        geographyLevel: "province",
        geographyId: provinceId,
        gameDate,
        tickIndex: tick,
        value: String(Number(province.employmentIndex.toFixed(4))),
        source,
      },
      {
        indicator: "housing",
        label: "Provincial housing",
        unit: "index",
        geographyLevel: "province",
        geographyId: provinceId,
        gameDate,
        tickIndex: tick,
        value: String(Number(province.housingIndex.toFixed(4))),
        source,
      },
    );
  }

  for (const [sectorId, sector] of Object.entries(runtime.sectors)) {
    rows.push({
      indicator: "conditions",
      label: `Sector conditions (${sectorId})`,
      unit: "index",
      geographyLevel: "sector",
      geographyId: sectorId,
      gameDate,
      tickIndex: tick,
      value: String(Number(sector.conditionsIndex.toFixed(4))),
      source,
    });
  }

  return rows;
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
  if (existing[0]) return { seeded: 0 };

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

  return { seeded: rows.length };
}

/**
 * Advance economy + write all observations for this tick in one transaction.
 * Never sets lastStatisticsTick unless the full observation set commits.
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
  if (already[0]) return { advanced: false as const, reason: "already" };

  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { advanced: false as const, reason: "no_world" };

  const meta = readMeta(ws.metadata);
  if (meta.worldPaused === true) {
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

  await db.transaction(async (tx) => {
    await tx.insert(statisticObservations).values(rows);
    const nextMeta = {
      ...meta,
      economyRuntime: runtime,
      lastStatisticsTick: tickIndex,
      serviceOutcomes: result.services,
      pendingEconomyPolicy: [],
    };
    await tx.update(worldState).set({ metadata: nextMeta }).where(eq(worldState.id, ws.id));
  });

  return { advanced: true as const, written: rows.length };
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
  const byIndicator = new Map<string, Array<{ gameDate: string; tickIndex: number; value: number }>>();
  for (const row of rows) {
    if (wanted && !wanted.has(row.indicator)) continue;
    const list = byIndicator.get(row.indicator) ?? [];
    list.push({
      gameDate: row.gameDate,
      tickIndex: Number(row.tickIndex),
      value: Number(row.value),
    });
    byIndicator.set(row.indicator, list);
  }

  return {
    geographyLevel,
    geographyId,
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
