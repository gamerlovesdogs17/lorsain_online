"use client";

import { useEffect, useMemo, useState } from "react";
import { formatGameDate } from "@lorsain/sim-core";
import { provinceDisplayName } from "@lorsain/content/geographic-names";
import { formatMarks, formatMarksFromBillions } from "@lorsain/content/world-config";

type Props = { baseline: Record<string, unknown> };

type Observation = {
  indicator: string;
  label: string;
  value: number;
  unit: string;
  gameDate: string;
};

type Point = { gameDate: string; tickIndex: number; value: number; source?: string };

type CategoryId = "economy" | "fiscal" | "people" | "society" | "environment";

const CATEGORIES: Array<{ id: CategoryId; title: string; indicators: string[] }> = [
  {
    id: "economy",
    title: "Economy and work",
    indicators: ["gdp", "gdp_growth", "gdp_per_capita", "unemployment_rate", "inflation_rate", "household_income", "housing_affordability"],
  },
  {
    id: "fiscal",
    title: "Public finances",
    indicators: ["gov_revenue", "gov_expenditure", "budget_balance", "national_debt", "poverty_rate"],
  },
  {
    id: "people",
    title: "Population and health",
    indicators: ["population", "population_growth", "birth_rate", "death_rate", "net_migration", "life_expectancy", "educational_attainment"],
  },
  {
    id: "society",
    title: "Safety and society",
    indicators: ["violent_crime_rate", "property_crime_rate", "homicide_rate", "incarceration_rate", "institutional_trust"],
  },
  {
    id: "environment",
    title: "Environment",
    indicators: ["carbon_emissions"],
  },
];

const LABELS: Record<string, string> = {
  gdp: "Gross domestic product",
  gdp_growth: "Real GDP growth",
  unemployment_rate: "Unemployment rate",
  inflation_rate: "Consumer price inflation",
  gdp_per_capita: "GDP per capita",
  household_income: "Median household income",
  poverty_rate: "Poverty rate",
  gov_revenue: "Government revenue",
  gov_expenditure: "Government expenditure",
  budget_balance: "Budget balance",
  national_debt: "National debt",
  population: "Population",
  population_growth: "Population growth",
  birth_rate: "Birth rate",
  death_rate: "Death rate",
  net_migration: "Net migration",
  violent_crime_rate: "Violent crime rate",
  property_crime_rate: "Property crime rate",
  homicide_rate: "Homicide rate",
  incarceration_rate: "Incarceration rate",
  life_expectancy: "Life expectancy",
  educational_attainment: "Tertiary educational attainment",
  housing_affordability: "Housing affordability",
  carbon_emissions: "Carbon emissions",
  institutional_trust: "Institutional trust",
  conditions: "Provincial conditions",
  employment: "Provincial employment",
  housing: "Provincial housing costs",
};

const CHART_INDICATORS = ["gdp_growth", "unemployment_rate", "inflation_rate", "gdp", "national_debt"];

function formatPoliticalDate(iso: string): string {
  if (!iso || iso === "baseline" || iso === "-") return "Not available";
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return formatGameDate(iso);
  return iso;
}

function formatValue(indicator: string, value: number, unit: string): string {
  if (!Number.isFinite(value)) return "Not available";
  const u = unit.toLowerCase();

  if (indicator === "population") {
    const millions = value;
    return `${millions.toFixed(1)} million ${millions === 1 ? "person" : "people"}`;
  }
  if (
    indicator === "gdp_growth" ||
    indicator === "inflation_rate" ||
    indicator === "population_growth" ||
    u.includes("percent a year")
  ) {
    const sign = value > 0 ? "+" : "";
    return `${sign}${value.toFixed(1)}% a year`;
  }
  if (
    ["unemployment_rate", "poverty_rate", "educational_attainment"].includes(indicator) ||
    (u === "percent" && !u.includes("100"))
  ) {
    return `${value.toFixed(1)}%`;
  }
  if (
    ["violent_crime_rate", "property_crime_rate", "homicide_rate", "incarceration_rate"].includes(
      indicator,
    ) ||
    u.includes("100,000")
  ) {
    return `${value.toFixed(1)} per 100,000 residents`;
  }
  if (["birth_rate", "death_rate"].includes(indicator) || u.includes("1,000")) {
    return `${value.toFixed(1)} per 1,000 residents`;
  }
  if (indicator === "net_migration" || u.includes("people a year")) {
    const n = Math.round(value);
    return `${n.toLocaleString("en-GB")} ${n === 1 ? "person" : "people"} a year`;
  }
  if (
    ["gdp", "gov_revenue", "gov_expenditure", "budget_balance", "national_debt"].includes(indicator) ||
    u.includes("billion marks") ||
    u.includes("billion currency")
  ) {
    return formatMarksFromBillions(value);
  }
  if (
    ["gdp_per_capita", "household_income"].includes(indicator) ||
    u === "marks" ||
    u.includes("currency units")
  ) {
    return formatMarks(value);
  }
  if (indicator === "carbon_emissions" || u.includes("megatonne")) {
    return `${value.toFixed(1)} megatonnes`;
  }
  if (indicator === "life_expectancy" || u === "years") {
    return `${value.toFixed(1)} years`;
  }
  if (indicator === "housing_affordability") {
    return `${value.toFixed(1)} times median income`;
  }
  if (u.includes("index")) {
    return value.toFixed(1);
  }
  return value.toFixed(1);
}

function changeLabel(points: Point[]): string | null {
  if (points.length < 2) return null;
  const first = points[0]!.value;
  const last = points.at(-1)!.value;
  if (!Number.isFinite(first) || !Number.isFinite(last) || first === 0) return null;
  const delta = last - first;
  const pct = (delta / Math.abs(first)) * 100;
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta.toFixed(1)} over the period (${sign}${pct.toFixed(1)}%)`;
}

function Sparkline({
  points,
  stroke,
  scenarioStartDate,
  unitLabel,
}: {
  points: Point[];
  stroke: string;
  scenarioStartDate?: string | null;
  unitLabel?: string;
}) {
  if (points.length < 2) {
    return (
      <p style={{ fontSize: "0.9rem", color: "var(--color-text-muted)" }}>
        A longer reporting series is needed before a chart can be drawn.
      </p>
    );
  }
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  // Avoid exaggerating tiny noise: pad span by at least 5% of |max| or 0.2.
  const rawSpan = Math.max(0.01, max - min);
  const pad = Math.max(rawSpan * 0.08, Math.abs(max) * 0.05, 0.2);
  const yMin = min - pad * 0.15;
  const yMax = max + pad * 0.15;
  const span = Math.max(0.01, yMax - yMin);
  const w = 640;
  const h = 180;
  const padL = 52;
  const padR = 12;
  const padT = 12;
  const padB = 28;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const xAt = (i: number) => padL + (i / (points.length - 1)) * innerW;
  const yAt = (v: number) => padT + innerH - ((v - yMin) / span) * innerH;
  const path = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(p.value).toFixed(1)}`)
    .join(" ");
  const yTicks = [yMax, (yMax + yMin) / 2, yMin];
  const startLabel = formatPoliticalDate(points[0]!.gameDate);
  const endLabel = formatPoliticalDate(points.at(-1)!.gameDate);
  let scenarioX: number | null = null;
  if (scenarioStartDate) {
    // Prefer the playable world date, then canonical baseline — never a stray future stub.
    let idx = points.findIndex((p) => p.gameDate === scenarioStartDate);
    if (idx < 0) {
      idx = points.findIndex((p) => p.source === "canonical_baseline");
    }
    if (idx < 0) {
      idx = points.findIndex(
        (p) => p.gameDate >= scenarioStartDate && p.source !== "scenario_history",
      );
    }
    if (idx >= 0) scenarioX = xAt(idx);
  }
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label="Indicator history">
      {yTicks.map((v, i) => {
        const y = padT + (i / 2) * innerH;
        return (
          <g key={i}>
            <line x1={padL} x2={w - padR} y1={y} y2={y} stroke="rgba(0,0,0,0.08)" />
            <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="10" fill="currentColor">
              {Object.is(v, -0) || Object.is(v, 0) ? "0" : v.toFixed(1)}
            </text>
          </g>
        );
      })}
      {scenarioX != null ? (
        <g>
          <line
            x1={scenarioX}
            x2={scenarioX}
            y1={padT}
            y2={padT + innerH}
            stroke="currentColor"
            strokeOpacity="0.35"
            strokeDasharray="4 3"
          />
          <text x={scenarioX + 4} y={padT + 10} fontSize="9" fill="currentColor" opacity="0.7">
            Scenario start
          </text>
        </g>
      ) : null}
      <path d={path} fill="none" stroke={stroke} strokeWidth="2.4" />
      {points.map((p, i) => {
        const label = `${formatPoliticalDate(p.gameDate)}: ${
          Object.is(p.value, -0) || Object.is(p.value, 0) ? "0" : p.value.toFixed(2)
        }${unitLabel ? ` ${unitLabel}` : ""}${p.source ? ` · ${p.source.replaceAll("_", " ")}` : ""}`;
        return (
          <circle key={i} cx={xAt(i)} cy={yAt(p.value)} r={3} fill={stroke}>
            <title>{label}</title>
          </circle>
        );
      })}
      <text x={padL} y={h - 8} fontSize="10" fill="currentColor">
        {startLabel}
      </text>
      <text x={w - padR} y={h - 8} textAnchor="end" fontSize="10" fill="currentColor">
        {endLabel}
      </text>
    </svg>
  );
}

export function StatisticsPanel({ baseline }: Props) {
  const [rows, setRows] = useState<Observation[]>([]);
  const [series, setSeries] = useState<Record<string, Point[]>>({});
  const [scenarioStartDate, setScenarioStartDate] = useState<string | null>(null);
  const [geographyId, setGeographyId] = useState("TER");
  const [geographyLevel, setGeographyLevel] = useState("national");
  const [provinces, setProvinces] = useState<string[]>([]);
  const [chartIndicator, setChartIndicator] = useState("gdp_growth");
  const [category, setCategory] = useState<CategoryId>("economy");
  const [rangeMonths, setRangeMonths] = useState(60);

  useEffect(() => {
    fetch("/api/statistics/latest")
      .then((r) => r.json())
      .then((d) => setRows(d.observations ?? []))
      .catch(() => setRows([]));
  }, []);

  useEffect(() => {
    const qs = new URLSearchParams({
      geographyLevel,
      geographyId,
      indicators: CHART_INDICATORS.concat([
        "conditions",
        "employment",
        "housing",
        "gov_revenue",
        "gov_expenditure",
        "budget_balance",
        "population",
        "violent_crime_rate",
        "life_expectancy",
        "carbon_emissions",
      ]).join(","),
      limit: "180",
    });
    fetch(`/api/statistics/series?${qs}`)
      .then((r) => r.json())
      .then((d) => {
        setSeries(d.series ?? {});
        setScenarioStartDate(d.scenarioStartDate ?? null);
        const geos = (d.geographies ?? []) as Array<{ geographyLevel: string; geographyId: string }>;
        setProvinces(
          geos
            .filter((g) => g.geographyLevel === "province")
            .map((g) => g.geographyId)
            .sort(),
        );
      })
      .catch(() => setSeries({}));
  }, [geographyId, geographyLevel]);

  const byIndicator = useMemo(() => {
    const map = new Map<string, Observation>();
    for (const r of rows) map.set(r.indicator, r);
    return map;
  }, [rows]);

  const chartPoints = useMemo(() => {
    let pts: Point[];
    if (geographyLevel === "province") {
      const key = ["conditions", "employment", "housing"].includes(chartIndicator)
        ? chartIndicator
        : "conditions";
      pts = series[key] ?? [];
    } else {
      pts = series[chartIndicator] ?? [];
    }
    return pts.slice(-rangeMonths);
  }, [series, chartIndicator, geographyLevel, rangeMonths]);

  const periodNote = useMemo(() => {
    if (chartPoints.length < 2) return null;
    const start = formatPoliticalDate(chartPoints[0]!.gameDate);
    const end = formatPoliticalDate(chartPoints.at(-1)!.gameDate);
    const months = chartPoints.length;
    return `${months} ${months === 1 ? "month" : "months"} · ${start} to ${end}`;
  }, [chartPoints]);

  const activeCategory = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0]!;

  const nationalBaseline = (baseline.national ?? {}) as Record<string, number>;

  return (
    <div style={{ display: "grid", gap: "1.35rem" }}>
      <section className="lo-card">
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.85rem", alignItems: "end" }}>
          <label className="lo-field">
            <span>Area</span>
            <select
              className="lo-input"
              value={`${geographyLevel}:${geographyId}`}
              onChange={(e) => {
                const [level, id] = e.target.value.split(":");
                setGeographyLevel(level);
                setGeographyId(id);
                if (level === "province") setChartIndicator("conditions");
                else setChartIndicator("gdp_growth");
              }}
            >
              <option value="national:TER">Terena (national)</option>
              {provinces.map((id) => (
                <option key={id} value={`province:${id}`}>
                  {provinceDisplayName(id)}
                </option>
              ))}
            </select>
          </label>
          <label className="lo-field">
            <span>Chart</span>
            <select
              className="lo-input"
              value={chartIndicator}
              onChange={(e) => setChartIndicator(e.target.value)}
            >
              {(geographyLevel === "province"
                ? ["conditions", "employment", "housing"]
                : CHART_INDICATORS
              ).map((id) => (
                <option key={id} value={id}>
                  {LABELS[id] ?? id}
                </option>
              ))}
            </select>
          </label>
          <label className="lo-field">
            <span>Range</span>
            <select
              className="lo-input"
              value={rangeMonths}
              onChange={(e) => setRangeMonths(Number(e.target.value))}
            >
              <option value={12}>12 months</option>
              <option value={36}>36 months</option>
              <option value={60}>60 months</option>
              <option value={180}>Full series</option>
            </select>
          </label>
        </div>
        <p className="lo-muted" style={{ marginTop: 8, fontSize: "0.8rem" }}>
          Charts use persisted observations. Early months may include modeled pre-launch estimates
          distinct from live multiplayer advances. Currency is the Terena mark.
        </p>

        <h2 style={{ fontSize: "1.15rem", marginTop: "1.1rem", marginBottom: "0.35rem" }}>
          {LABELS[chartIndicator] ?? "Selected indicator"}
        </h2>
        {chartPoints.length > 0 ? (
          <p style={{ fontSize: "1.45rem", fontWeight: 600, margin: "0 0 0.35rem" }}>
            {formatValue(
              chartIndicator,
              chartPoints.at(-1)!.value,
              byIndicator.get(chartIndicator)?.unit ?? "index",
            )}
          </p>
        ) : null}
        {changeLabel(chartPoints) ? (
          <p style={{ fontSize: "0.9rem", color: "var(--color-text-muted)", marginBottom: "0.5rem" }}>
            {changeLabel(chartPoints)}
          </p>
        ) : null}
        <Sparkline
          points={chartPoints}
          stroke="var(--color-accent, #1f4b6e)"
          scenarioStartDate={scenarioStartDate}
          unitLabel={byIndicator.get(chartIndicator)?.unit}
        />
        <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)", marginTop: "0.4rem" }}>
          {periodNote ?? "No historical series is available for this area yet."}
        </p>
      </section>

      <section className="lo-card">
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.85rem" }}>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={category === c.id ? "lo-btn lo-btn-primary" : "lo-btn lo-btn-ghost"}
              onClick={() => setCategory(c.id)}
            >
              {c.title}
            </button>
          ))}
        </div>
        <h2 style={{ fontSize: "1.05rem", marginBottom: "0.65rem" }}>{activeCategory.title}</h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "0.85rem",
          }}
        >
          {activeCategory.indicators.map((id) => {
            const row = byIndicator.get(id);
            const pts = series[id] ?? [];
            const value = row?.value ?? pts.at(-1)?.value;
            const unit = row?.unit ?? "index";
            const asOf = row?.gameDate ?? pts.at(-1)?.gameDate ?? "";
            const delta =
              pts.length >= 2 ? pts.at(-1)!.value - pts[0]!.value : null;
            return (
              <article
                key={id}
                style={{
                  borderTop: "1px solid var(--color-border, #d8dde3)",
                  paddingTop: "0.55rem",
                }}
              >
                <h3 style={{ fontSize: "0.92rem", margin: 0 }}>{LABELS[id] ?? id}</h3>
                <p style={{ fontSize: "1.2rem", fontWeight: 600, margin: "0.25rem 0" }}>
                  {value != null && Number.isFinite(value) ? formatValue(id, value, unit) : "Not available"}
                </p>
                <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", margin: 0 }}>
                  {asOf ? `As of ${formatPoliticalDate(asOf)}` : "No observation yet"}
                  {delta != null && Number.isFinite(delta)
                    ? ` · ${delta > 0 ? "+" : ""}${delta.toFixed(1)} over the chart period`
                    : ""}
                </p>
              </article>
            );
          })}
        </div>
        {rows.length === 0 ? (
          <p style={{ fontSize: "0.9rem", color: "var(--color-text-muted)", marginTop: "0.75rem" }}>
            Starting reference figures are shown until monthly observations are recorded.
            {typeof nationalBaseline.output_index === "number"
              ? ` Reference output index: ${nationalBaseline.output_index.toFixed(0)}.`
              : ""}
          </p>
        ) : null}
      </section>
    </div>
  );
}
