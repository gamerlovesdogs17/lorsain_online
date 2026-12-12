"use client";

import { useEffect, useMemo, useState } from "react";
import { formatGameDate } from "@lorsain/sim-core";
import { provinceDisplayName } from "@lorsain/content/geographic-names";

type Props = { baseline: Record<string, unknown> };

type Observation = {
  indicator: string;
  label: string;
  value: number;
  unit: string;
  gameDate: string;
};

type Point = { gameDate: string; tickIndex: number; value: number };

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
    u.includes("billion")
  ) {
    const abs = Math.abs(value);
    const formatted = abs >= 100 ? abs.toFixed(0) : abs.toFixed(1);
    const signed = value < 0 ? `-${formatted}` : formatted;
    return `${signed} billion currency units`;
  }
  if (["gdp_per_capita", "household_income"].includes(indicator) || u.includes("currency units")) {
    return `${Math.round(value).toLocaleString("en-GB")} currency units`;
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

function Sparkline({ points, stroke }: { points: Point[]; stroke: string }) {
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
  const span = Math.max(0.01, max - min);
  const w = 640;
  const h = 160;
  const path = points
    .map((p, i) => {
      const x = (i / (points.length - 1)) * w;
      const y = h - ((p.value - min) / span) * (h - 8) - 4;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label="Indicator history">
      <path d={path} fill="none" stroke={stroke} strokeWidth="2.4" />
    </svg>
  );
}

export function StatisticsPanel({ baseline }: Props) {
  const [rows, setRows] = useState<Observation[]>([]);
  const [series, setSeries] = useState<Record<string, Point[]>>({});
  const [geographyId, setGeographyId] = useState("TER");
  const [geographyLevel, setGeographyLevel] = useState("national");
  const [provinces, setProvinces] = useState<string[]>([]);
  const [chartIndicator, setChartIndicator] = useState("gdp_growth");
  const [category, setCategory] = useState<CategoryId>("economy");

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
    if (geographyLevel === "province") {
      const key = ["conditions", "employment", "housing"].includes(chartIndicator)
        ? chartIndicator
        : "conditions";
      return series[key] ?? [];
    }
    return series[chartIndicator] ?? [];
  }, [series, chartIndicator, geographyLevel]);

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
        </div>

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
        <Sparkline points={chartPoints} stroke="var(--color-accent, #1f4b6e)" />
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
