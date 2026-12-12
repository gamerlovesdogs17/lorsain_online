import { and, desc, eq } from "drizzle-orm";
import type { Database } from "../index";
import { statisticObservations, worldState } from "../schema";
import economyBaseline from "@lorsain/content/economy/terena-2028";

type National = {
  output_index?: number;
  employment_index?: number;
  price_index?: number;
  real_wage_index?: number;
  housing_index?: number;
  confidence_index?: number;
  fiscal_pressure?: number;
};

const INDICATORS: Array<{ key: keyof National; indicator: string; label: string; unit: string }> = [
  { key: "output_index", indicator: "output", label: "Economic output index", unit: "index" },
  { key: "employment_index", indicator: "employment", label: "Employment index", unit: "index" },
  { key: "price_index", indicator: "price", label: "Price level index", unit: "index" },
  { key: "real_wage_index", indicator: "real_wage", label: "Real wages index", unit: "index" },
  { key: "housing_index", indicator: "housing", label: "Housing cost index", unit: "index" },
  { key: "confidence_index", indicator: "confidence", label: "Confidence index", unit: "index" },
  { key: "fiscal_pressure", indicator: "fiscal_pressure", label: "Fiscal pressure", unit: "index" },
];

function readMeta(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" ? { ...(raw as Record<string, unknown>) } : {};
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
      ),
    )
    .limit(1);
  if (existing[0]) return { seeded: 0 };

  const national = (economyBaseline as { national?: National }).national ?? {};
  let seeded = 0;
  for (const ind of INDICATORS) {
    const value = national[ind.key];
    if (typeof value !== "number") continue;
    await db
      .insert(statisticObservations)
      .values({
        indicator: ind.indicator,
        label: ind.label,
        unit: ind.unit,
        geographyLevel: "national",
        geographyId: "TER",
        gameDate: ws.gameDate,
        tickIndex: String(ws.tickIndex),
        value: String(value),
        source: "canonical_baseline",
      })
      .onConflictDoNothing();
    seeded += 1;
  }
  return { seeded };
}

/**
 * Advance national indices one in-game month (exactly once per tickIndex).
 * Deterministic seeded drift from prior values + annual trends.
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

  await ensureBaselineStatistics(db);

  const prior = await db
    .select()
    .from(statisticObservations)
    .where(
      and(
        eq(statisticObservations.geographyLevel, "national"),
        eq(statisticObservations.geographyId, "TER"),
      ),
    )
    .orderBy(desc(statisticObservations.createdAt))
    .limit(50);

  const byIndicator = new Map<string, number>();
  for (const row of prior) {
    if (!byIndicator.has(row.indicator)) {
      byIndicator.set(row.indicator, Number(row.value));
    }
  }

  const trends = ((economyBaseline as { national_annual_trend?: Record<string, number> })
    .national_annual_trend ?? {}) as Record<string, number>;
  const trendMap: Record<string, number> = {
    output: (trends.output ?? 0) / 12,
    employment: (trends.employment ?? 0) / 12,
    price: (trends.prices ?? 0) / 12,
    real_wage: (trends.real_wages ?? 0) / 12,
    housing: (trends.housing ?? 0) / 12,
    confidence: 0,
    fiscal_pressure: 0,
  };

  let written = 0;
  for (const ind of INDICATORS) {
    const seed = Math.abs(hash(`${tickIndex}:${ind.indicator}`));
    let next: number;
    if (ind.indicator === "fiscal_pressure") {
      const prev = byIndicator.get(ind.indicator) ?? 0.41;
      const noise = ((seed % 1000) / 1000 - 0.5) * 0.01;
      next = clamp(prev + noise, 0.05, 0.95);
    } else {
      const prev = byIndicator.get(ind.indicator) ?? 100;
      // Annual trends are percent points (e.g. 0.45 => +0.45 index/year).
      const noise = ((seed % 1000) / 1000 - 0.5) * 0.35;
      next = clamp(prev + (trendMap[ind.indicator] ?? 0) + noise, 70, 140);
    }
    await db
      .insert(statisticObservations)
      .values({
        indicator: ind.indicator,
        label: ind.label,
        unit: ind.unit,
        geographyLevel: "national",
        geographyId: "TER",
        gameDate,
        tickIndex: String(tickIndex),
        value: String(Number(next.toFixed(2))),
        source: "simulation",
      })
      .onConflictDoNothing();
    written += 1;
  }

  const [ws] = await db.select().from(worldState).limit(1);
  if (ws) {
    const meta = readMeta(ws.metadata);
    meta.lastStatisticsTick = tickIndex;
    await db.update(worldState).set({ metadata: meta }).where(eq(worldState.id, ws.id));
  }

  return { advanced: true as const, written };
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
    .limit(100);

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

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
