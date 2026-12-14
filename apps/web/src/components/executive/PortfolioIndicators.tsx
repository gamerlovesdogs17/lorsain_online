import Link from "next/link";
import { getDb } from "@/lib/db";
import { latestNationalStatistics } from "@lorsain/db/services/statistics-authoritative";

/** Authoritative portfolio → national indicator mapping (only modeled series). */
export const PORTFOLIO_INDICATORS: Record<string, string[]> = {
  finance: ["gov_revenue", "gov_expenditure", "budget_balance", "national_debt", "fiscal_pressure"],
  economy: ["gdp", "gdp_growth", "output", "inflation_rate", "price", "confidence"],
  labour: ["employment", "unemployment_rate", "real_wage", "household_income"],
  health: ["life_expectancy", "population", "death_rate"],
  education: ["educational_attainment", "population"],
  environment: ["carbon_emissions"],
  energy: ["carbon_emissions", "output"],
  agriculture: ["output", "employment"],
  transport: ["housing", "housing_affordability", "output"],
  interior: ["violent_crime_rate", "property_crime_rate", "institutional_trust"],
  justice: ["incarceration_rate", "institutional_trust", "homicide_rate"],
  defence: ["gov_expenditure", "institutional_trust"],
  foreign_affairs: ["institutional_trust", "confidence"],
};

function formatValue(value: number, unit: string | null | undefined) {
  if (unit === "percent" || unit === "%") return `${value.toFixed(1)}%`;
  if (Math.abs(value) >= 1000) return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return value.toFixed(2);
}

export async function PortfolioIndicators({
  portfolioId,
  portfolioName,
}: {
  portfolioId: string;
  portfolioName: string;
}) {
  const keys = PORTFOLIO_INDICATORS[portfolioId] ?? [];
  if (!keys.length) {
    return (
      <section className="lo-card lo-portfolio-indicators">
        <p className="lo-eyebrow">National conditions</p>
        <h2 style={{ margin: "0 0 8px", fontFamily: "var(--font-serif)", fontSize: "1.1rem" }}>
          Portfolio statistics
        </h2>
        <p className="lo-muted" style={{ margin: 0 }}>
          No dedicated national indicators are mapped to {portfolioName} in the current model. See{" "}
          <Link href="/statistics">national statistics</Link> for the full set.
        </p>
      </section>
    );
  }

  const observations = await latestNationalStatistics(getDb()).catch(() => []);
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
        Authoritative observations from the national statistics model — not invented dashboard
        filler.
      </p>
      {rows.length === 0 ? (
        <p className="lo-muted">
          Mapped indicators are not yet populated. Open{" "}
          <Link href="/statistics">Statistics</Link> after scenario history is ensured.
        </p>
      ) : (
        <dl className="lo-portfolio-stat-grid">
          {rows.map((o) => (
            <div key={o.indicator}>
              <dt>{o.label}</dt>
              <dd>
                {formatValue(o.value, o.unit)}
                <span className="lo-portfolio-stat-meta"> · {o.gameDate}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p style={{ margin: "12px 0 0", fontSize: "0.85rem" }}>
        <Link href="/statistics">Full national statistics →</Link>
      </p>
    </section>
  );
}
