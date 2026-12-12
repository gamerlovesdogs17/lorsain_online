"use client";

import { useEffect, useMemo, useState } from "react";

type Props = { baseline: Record<string, unknown> };

type Observation = {
  indicator: string;
  label: string;
  value: number;
  unit: string;
  gameDate: string;
};

type Point = { gameDate: string; tickIndex: number; value: number };

const LABELS: Record<string, { label: string; unit: string }> = {
  gdp: { label: "Gross domestic product", unit: "billion currency" },
  gdp_growth: { label: "Real GDP growth", unit: "% YoY" },
  unemployment_rate: { label: "Unemployment rate", unit: "%" },
  inflation_rate: { label: "Consumer price inflation", unit: "% YoY" },
  gdp_per_capita: { label: "GDP per capita", unit: "currency" },
  household_income: { label: "Median household income", unit: "currency" },
  poverty_rate: { label: "Poverty rate", unit: "%" },
  gov_revenue: { label: "Government revenue", unit: "billion currency" },
  gov_expenditure: { label: "Government expenditure", unit: "billion currency" },
  budget_balance: { label: "Budget balance", unit: "billion currency" },
  national_debt: { label: "National debt", unit: "billion currency" },
  population: { label: "Population", unit: "millions" },
  violent_crime_rate: { label: "Violent crime rate", unit: "per 100k" },
  property_crime_rate: { label: "Property crime rate", unit: "per 100k" },
  homicide_rate: { label: "Homicide rate", unit: "per 100k" },
  life_expectancy: { label: "Life expectancy", unit: "years" },
  educational_attainment: { label: "Tertiary attainment", unit: "%" },
  housing_affordability: { label: "Housing affordability", unit: "ratio" },
  carbon_emissions: { label: "Carbon emissions", unit: "Mt" },
  output: { label: "Economic output index", unit: "index" },
  employment: { label: "Employment index", unit: "index" },
  price: { label: "Price level index", unit: "index" },
  real_wage: { label: "Real wages index", unit: "index" },
  housing: { label: "Housing cost index", unit: "index" },
  confidence: { label: "Business and consumer confidence", unit: "index" },
  fiscal_pressure: { label: "Fiscal pressure", unit: "index" },
  healthcare_access: { label: "Healthcare access", unit: "index" },
  education_quality: { label: "Education quality", unit: "index" },
  public_safety: { label: "Public safety", unit: "index" },
  crime: { label: "Crime index", unit: "index" },
  environmental_quality: { label: "Environmental quality", unit: "index" },
  social_cohesion: { label: "Social cohesion", unit: "index" },
  life_satisfaction: { label: "Life satisfaction", unit: "index" },
  conditions: { label: "Conditions index", unit: "index" },
};

const CHART_INDICATORS = [
  "gdp_growth",
  "unemployment_rate",
  "inflation_rate",
  "gdp",
  "national_debt",
];

const PRIMARY_TABLE = [
  "gdp",
  "gdp_growth",
  "unemployment_rate",
  "inflation_rate",
  "gdp_per_capita",
  "household_income",
  "poverty_rate",
  "budget_balance",
  "national_debt",
  "population",
  "violent_crime_rate",
  "life_expectancy",
  "educational_attainment",
  "housing_affordability",
  "carbon_emissions",
];

function Sparkline({ points, stroke }: { points: Point[]; stroke: string }) {
  if (points.length < 2) {
    return <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>Need more months for a chart.</p>;
  }
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(0.01, max - min);
  const w = 520;
  const h = 120;
  const path = points
    .map((p, i) => {
      const x = (i / (points.length - 1)) * w;
      const y = h - ((p.value - min) / span) * (h - 8) - 4;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label="Indicator history">
      <path d={path} fill="none" stroke={stroke} strokeWidth="2.2" />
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

  const national = (baseline.national ?? {}) as Record<string, number>;
  const keyMap: Record<string, string> = {
    output_index: "output",
    employment_index: "employment",
    price_index: "price",
    real_wage_index: "real_wage",
    housing_index: "housing",
    confidence_index: "confidence",
    fiscal_pressure: "fiscal_pressure",
  };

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
      indicators: CHART_INDICATORS.concat(["conditions", "employment", "housing"]).join(","),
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

  const display =
    rows.length > 0
      ? PRIMARY_TABLE.map((id) => rows.find((r) => r.indicator === id)).filter(
          (r): r is Observation => Boolean(r),
        )
      : Object.entries(national)
          .filter(([, v]) => typeof v === "number")
          .map(([k, v]) => {
            const indicator = keyMap[k] ?? k;
            return {
              indicator,
              label: LABELS[indicator]?.label ?? k.replaceAll("_", " "),
              value: v as number,
              unit: LABELS[indicator]?.unit ?? "index",
              gameDate: "baseline",
            };
          });

  const chartPoints = useMemo(() => {
    if (geographyLevel === "province") {
      const key = chartIndicator === "output" ? "conditions" : chartIndicator;
      return series[key] ?? series.conditions ?? [];
    }
    return series[chartIndicator] ?? [];
  }, [series, chartIndicator, geographyLevel]);

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <div className="lo-card">
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "end" }}>
          <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.85rem" }}>
            Geography
            <select
              value={`${geographyLevel}:${geographyId}`}
              onChange={(e) => {
                const [level, id] = e.target.value.split(":");
                setGeographyLevel(level);
                setGeographyId(id);
                if (level === "province") setChartIndicator("conditions");
                else setChartIndicator("output");
              }}
            >
              <option value="national:TER">National (Terena)</option>
              {provinces.map((id) => (
                <option key={id} value={`province:${id}`}>
                  Province {id}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.85rem" }}>
            Chart series
            <select value={chartIndicator} onChange={(e) => setChartIndicator(e.target.value)}>
              {(geographyLevel === "province"
                ? ["conditions", "employment", "housing"]
                : CHART_INDICATORS
              ).map((id) => (
                <option key={id} value={id}>
                  {LABELS[id]?.label ?? id}
                </option>
              ))}
            </select>
          </label>
        </div>
        <h2 style={{ fontSize: "1rem", marginTop: "1rem" }}>Historical series</h2>
        <Sparkline points={chartPoints} stroke="var(--color-accent, #1f4b6e)" />
        <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
          {chartPoints.length
            ? `${chartPoints.length} months · ${chartPoints[0]?.gameDate} → ${chartPoints.at(-1)?.gameDate}`
            : "No persisted history yet for this geography."}
        </p>
      </div>

      <div className="lo-card">
        <h2 style={{ fontSize: "1rem" }}>
          {geographyLevel === "national" ? "National overview" : `Province ${geographyId}`}
        </h2>
        <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          {rows.length
            ? "Latest simulated observations."
            : "Canonical starting indices (live monthly history appears after the world advances)."}
        </p>
        <table className="lo-table">
          <thead>
            <tr>
              <th>Indicator</th>
              <th>Value</th>
              <th>Unit</th>
              <th>As of</th>
            </tr>
          </thead>
          <tbody>
            {(geographyLevel === "national"
              ? display
              : (["conditions", "employment", "housing"] as const).map((indicator) => {
                  const pts = series[indicator] ?? [];
                  const last = pts.at(-1);
                  return {
                    indicator,
                    label: LABELS[indicator]?.label ?? indicator,
                    value: last?.value ?? Number.NaN,
                    unit: "index",
                    gameDate: last?.gameDate ?? "-",
                  };
                })
            ).map((r) => (
              <tr key={r.indicator}>
                <td>{r.label}</td>
                <td>{Number.isFinite(r.value) ? r.value.toFixed(1) : "-"}</td>
                <td>{r.unit}</td>
                <td>{r.gameDate}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
