import Link from "next/link";
import { getDb } from "@/lib/db";
import {
  latestNationalStatistics,
  statisticsSeries,
} from "@lorsain/db/services/statistics-authoritative";
import {
  IndicatorSparkline,
  changeOverPeriod,
  type SparkPoint,
} from "@/components/statistics/IndicatorSparkline";

/**
 * Authoritative portfolio → national indicator mapping.
 * Weak / misleading associations removed or marked contextual-only.
 */
export const PORTFOLIO_INDICATORS: Record<
  string,
  { keys: string[]; note?: string }
> = {
  finance: {
    keys: ["gov_revenue", "gov_expenditure", "budget_balance", "national_debt", "fiscal_pressure"],
  },
  economy: {
    keys: ["gdp", "gdp_growth", "inflation_rate", "output", "confidence"],
  },
  labour: {
    keys: ["employment", "unemployment_rate", "real_wage", "household_income"],
  },
  health: {
    keys: ["life_expectancy", "population", "death_rate"],
  },
  education: {
    keys: ["educational_attainment", "population"],
  },
  environment: {
    keys: ["carbon_emissions"],
  },
  energy: {
    keys: ["carbon_emissions"],
    note: "Energy-specific production series are not separately modeled; emissions provide limited context only.",
  },
  agriculture: {
    keys: ["output", "employment"],
    note: "Sector-specific agricultural series are limited; national output and employment are contextual.",
  },
  transport: {
    keys: [],
    note: "No directly relevant national transport indicators are modeled. Housing and affordability are not treated as portfolio metrics here.",
  },
  interior: {
    keys: ["violent_crime_rate", "property_crime_rate", "institutional_trust"],
  },
  justice: {
    keys: ["incarceration_rate", "institutional_trust", "homicide_rate"],
  },
  defence: {
    keys: [],
    note: "Defence-specific capability series are not modeled. Broad expenditure and trust figures are omitted to avoid misleading portfolio claims.",
  },
  foreign_affairs: {
    keys: [],
    note: "No dedicated foreign-affairs indicators are modeled. Institutional trust is not presented as a portfolio metric.",
  },
};

function formatValue(value: number, unit: string | null | undefined) {
  if (unit === "percent" || unit === "%") return `${value.toFixed(1)}%`;
  if (Math.abs(value) >= 1000) return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return value.toFixed(2);
}

const CHART_PRIORITY = new Set([
  "gov_revenue",
  "gov_expenditure",
  "budget_balance",
  "national_debt",
  "fiscal_pressure",
  "gdp",
  "gdp_growth",
  "inflation_rate",
  "employment",
  "unemployment_rate",
  "real_wage",
  "household_income",
]);

export async function PortfolioIndicators({
  portfolioId,
  portfolioName,
}: {
  portfolioId: string;
  portfolioName: string;
}) {
  const mapping = PORTFOLIO_INDICATORS[portfolioId] ?? { keys: [] };
  const keys = mapping.keys;

  if (!keys.length) {
    return (
      <section className="lo-card lo-portfolio-indicators">
        <p className="lo-eyebrow">National conditions</p>
        <h2 style={{ margin: "0 0 8px", fontFamily: "var(--font-serif)", fontSize: "1.1rem" }}>
          Portfolio statistics
        </h2>
        <p className="lo-muted" style={{ margin: 0 }}>
          {mapping.note ??
            `No dedicated national indicators are mapped to ${portfolioName} in the current model.`}{" "}
          See <Link href="/statistics">national statistics</Link> for the full set.
        </p>
      </section>
    );
  }

  const db = getDb();
  const [observations, seriesPack] = await Promise.all([
    latestNationalStatistics(db).catch(() => [] as Awaited<ReturnType<typeof latestNationalStatistics>>),
    statisticsSeries(db, { indicators: keys, limit: 48 }).catch(() => null),
  ]);
  const byKey = new Map(observations.map((o) => [o.indicator, o]));
  const rows = keys
    .map((k) => byKey.get(k))
    .filter((o): o is NonNullable<typeof o> => Boolean(o));

  return (
    <section className="lo-card lo-portfolio-indicators">
      <p className="lo-eyebrow">National conditions</p>
      <h2 style={{ margin: "0 0 8px", fontFamily: "var(--font-serif)", fontSize: "1.1rem" }}>
        Indicators for {portfolioName}
      </h2>
      <p className="lo-muted" style={{ marginTop: 0 }}>
        Authoritative observations from the national statistics model — current value and
        historical direction where a series exists. Charts do not attribute movements to a
        particular ministerial decision.
      </p>
      {mapping.note ? <p className="lo-muted">{mapping.note}</p> : null}
      {rows.length === 0 ? (
        <p className="lo-muted">
          Mapped indicators are not yet populated. Open{" "}
          <Link href="/statistics">Statistics</Link> after scenario history is ensured.
        </p>
      ) : (
        <div className="lo-portfolio-stat-charts">
          {rows.map((o) => {
            const pts = (seriesPack?.series?.[o.indicator] ?? []) as SparkPoint[];
            const showChart = CHART_PRIORITY.has(o.indicator) && pts.length >= 2;
            const change = showChart ? changeOverPeriod(pts) : null;
            return (
              <article key={o.indicator} className="lo-portfolio-stat-block">
                <header>
                  <h3 style={{ margin: 0, fontSize: "0.95rem", fontFamily: "var(--font-serif)" }}>
                    {o.label}
                  </h3>
                  <p style={{ margin: "4px 0 0", fontSize: "1.15rem", fontWeight: 600 }}>
                    {formatValue(o.value, o.unit)}
                    <span className="lo-portfolio-stat-meta"> · {o.gameDate}</span>
                  </p>
                  {change ? (
                    <p className="lo-muted" style={{ margin: "2px 0 0", fontSize: "0.8rem" }}>
                      {change}
                    </p>
                  ) : null}
                </header>
                {showChart ? (
                  <IndicatorSparkline points={pts} label={o.label} height={64} />
                ) : null}
              </article>
            );
          })}
        </div>
      )}
      <p style={{ margin: "12px 0 0", fontSize: "0.85rem" }}>
        <Link href="/statistics">Full national statistics →</Link>
      </p>
    </section>
  );
}
