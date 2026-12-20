"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  formatLorsain,
  formatLorsainCompact,
  formatLorsainMillions,
  formatLorsainNumber,
  formatLorsainPercent,
} from "@/lib/currency/lorsainCurrency";
import { ECONOMY_NAV, SectionNav } from "@/components/lorsain/SectionNav";

type HistoryPoint = { turn: number; value?: number; rate?: number };
type Sector = {
  type: string;
  label: string;
  totalMarketAnchor: number;
  ownedPercent: number;
  largestState?: { stateName: string } | null;
  avgGrowth?: number | null;
};
type Outlook = {
  currentTurn: number;
  currencyCode: string;
  pulse: {
    gdpMillions: number;
    gdpPerCapita: number;
    gdpGrowth: { value: number | null };
    inflation: { value: number | null; target: number };
    primeRate: { value: number | null; neutral: number; heldTurns: number | null };
    credit: {
      rating: string | null;
      debtToGdpRatio: number | null;
      debtTrajectory: string | null;
      primaryBalancePct: number | null;
      stabilisingPrimaryBalancePct: number | null;
    };
  };
  realEconomy: {
    wageGrowth: number | null;
    tradeGrowth: number | null;
    unemployment: { value: number | null; trend: number | null };
    medianIncome: { value: number | null; trend: number | null };
    realMedianIncome: number | null;
    population: number | null;
  };
  markets: {
    chairName: string | null;
    stockMarketCap: number | null;
    exchangeName: string | null;
    forexRate: number | null;
    surplus: number | null;
    deficitToGdp: number | null;
  };
  sectorMix: Sector[];
  stateOwnership?: {
    concentration: number;
    status: { label: string; note?: string; tier?: string };
  };
  plannedEconomy?: unknown;
  history?: HistoryPoint[];
};

async function getOutlook(): Promise<Outlook> {
  const res = await fetch("/api/country/ter/economy", { cache: "no-store" });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return (await res.json()) as Outlook;
}

function Stat({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "positive" | "negative";
}) {
  return (
    <div className="lr-stat">
      <p className="lr-label">{label}</p>
      <p
        className={`lr-stat-value mt-1.5 !text-[1.4rem] ${
          tone === "negative"
            ? "!text-[var(--lr-negative)]"
            : tone === "positive"
              ? "!text-[var(--lr-positive)]"
              : ""
        }`}
      >
        {value}
      </p>
      {note ? <p className="mt-1 text-xs leading-snug text-[var(--lr-muted)]">{note}</p> : null}
    </div>
  );
}

export function EconomyClient() {
  const [data, setData] = useState<Outlook | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const load = useCallback(() => {
    setStatus("loading");
    getOutlook()
      .then((result) => {
        setData(result);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  }, []);

  useEffect(() => {
    let cancelled = false;
    getOutlook()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setStatus("ready");
      })
      .catch(() => !cancelled && setStatus("error"));
    return () => {
      cancelled = true;
    };
  }, []);

  const pulse = data?.pulse;
  const real = data?.realEconomy;
  const markets = data?.markets;
  const sectors = [...(data?.sectorMix ?? [])].sort(
    (a, b) => b.totalMarketAnchor - a.totalMarketAnchor
  );
  const totalSectorMarket = sectors.reduce((sum, sector) => sum + sector.totalMarketAnchor, 0) || 1;

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <SectionNav items={ECONOMY_NAV} label="Economy sections" />
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">Republic of Terena · National accounts</p>
              <h1 className="lr-title mt-1">The national economy</h1>
              <p className="lr-lede mt-2">
                Output, prices, employment, public finances and the markets of Terena. National
                figures update as the simulation clock advances. All amounts are in Terenan marks
                (Ŧ).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/country/ter/economy" className="lr-btn lr-btn-sm">
                Detailed outlook
              </Link>
              <Link href="/country/ter/budget" className="lr-btn lr-btn-sm">
                Federal budget
              </Link>
              <Link href="/country/ter/central-bank" className="lr-btn lr-btn-sm">
                Central Bank
              </Link>
            </div>
          </div>
        </header>

        {status === "loading" ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="lr-skeleton h-24 w-full" />
            ))}
          </div>
        ) : status === "error" || !data || !pulse || !real || !markets ? (
          <div className="lr-empty">
            <p className="lr-empty-strong">The national accounts did not load.</p>
            <p className="mt-1">
              The server may be busy processing a turn. No figures are shown as zero while data is
              unavailable.
            </p>
            <button type="button" className="lr-btn lr-btn-sm mt-3" onClick={load}>
              Try again
            </button>
          </div>
        ) : (
          <>
            <section>
              <p className="lr-meta mb-3">Economic pulse · Turn {data.currentTurn}</p>
              <div className="lr-grid lr-grid-4">
                <Stat
                  label="Gross domestic product"
                  value={formatLorsainMillions(pulse.gdpMillions)}
                  note={`${formatLorsain(pulse.gdpPerCapita)} per person`}
                />
                <Stat
                  label="GDP growth"
                  value={formatLorsainPercent(pulse.gdpGrowth.value)}
                  note="Central Bank national figure"
                  tone={(pulse.gdpGrowth.value ?? 0) >= 0 ? "positive" : "negative"}
                />
                <Stat
                  label="Inflation"
                  value={formatLorsainPercent(pulse.inflation.value)}
                  note={`Target ${formatLorsainPercent(pulse.inflation.target)}`}
                  tone={
                    (pulse.inflation.value ?? 0) > pulse.inflation.target ? "negative" : undefined
                  }
                />
                <Stat
                  label="Prime rate"
                  value={formatLorsainPercent(pulse.primeRate.value)}
                  note={`Neutral ${formatLorsainPercent(pulse.primeRate.neutral)}${
                    pulse.primeRate.heldTurns != null
                      ? ` · held ${pulse.primeRate.heldTurns} turns`
                      : ""
                  }`}
                />
              </div>
            </section>

            <div className="lr-split mt-5">
              <div className="space-y-5">
                <section className="lr-card lr-card-pad">
                  <div className="lr-row">
                    <h2 className="lr-section-title">Households and work</h2>
                    <Link href="/country/ter/economy" className="lr-link text-xs font-semibold">
                      Detailed outlook
                    </Link>
                  </div>
                  <div className="lr-grid lr-grid-3 mt-4">
                    <Stat
                      label="Unemployment"
                      value={formatLorsainPercent(real.unemployment.value)}
                      note={
                        real.unemployment.trend != null
                          ? `Trend ${real.unemployment.trend > 0 ? "+" : ""}${formatLorsainNumber(real.unemployment.trend, 2)}`
                          : undefined
                      }
                    />
                    <Stat
                      label="Median income"
                      value={
                        real.medianIncome.value != null
                          ? formatLorsain(real.medianIncome.value)
                          : "Unavailable"
                      }
                      note={
                        real.realMedianIncome != null
                          ? `${formatLorsain(real.realMedianIncome)} in purchasing power`
                          : undefined
                      }
                    />
                    <Stat
                      label="Population"
                      value={formatLorsainNumber(real.population)}
                      note="Across all provinces"
                    />
                    <Stat label="Wage growth" value={formatLorsainPercent(real.wageGrowth)} />
                    <Stat label="Trade growth" value={formatLorsainPercent(real.tradeGrowth)} />
                    <Stat
                      label="Credit rating"
                      value={pulse.credit.rating ?? "Unrated"}
                      note={
                        pulse.credit.debtToGdpRatio != null
                          ? `Public debt ${formatLorsainPercent(pulse.credit.debtToGdpRatio)} of GDP`
                          : "No debt ratio yet"
                      }
                    />
                  </div>
                </section>

                <section className="lr-card lr-card-pad">
                  <div className="lr-row">
                    <h2 className="lr-section-title">The national market</h2>
                    <Link href="/country/ter/economy" className="lr-link text-xs font-semibold">
                      Sector board
                    </Link>
                  </div>
                  {sectors.length === 0 ? (
                    <div className="lr-empty mt-4">
                      No sector market data is available for Terena yet.
                    </div>
                  ) : (
                    <div className="mt-4 space-y-3.5">
                      {sectors.map((sector) => (
                        <div key={sector.type}>
                          <div className="flex items-baseline justify-between gap-4">
                            <div>
                              <p className="text-sm font-medium">{sector.label}</p>
                              <p className="text-xs text-[var(--lr-muted)]">
                                {sector.largestState
                                  ? `Largest market: ${sector.largestState.stateName}`
                                  : "National market"}
                                {sector.avgGrowth != null
                                  ? ` · growth ${formatLorsainPercent(sector.avgGrowth)}`
                                  : ""}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-sm font-semibold tabular-nums">
                                {formatLorsainCompact(sector.totalMarketAnchor)}
                              </p>
                              <p className="text-xs text-[var(--lr-muted)]">
                                {formatLorsainPercent(sector.ownedPercent, 0)} corporate
                              </p>
                            </div>
                          </div>
                          <div className="lr-bar-track mt-1.5">
                            <div
                              className="lr-bar-fill"
                              style={{
                                width: `${Math.max(3, (sector.totalMarketAnchor / totalSectorMarket) * 100)}%`,
                                background: "var(--lr-accent)",
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              <aside className="space-y-5">
                <section className="lr-card lr-card-pad">
                  <h2 className="lr-section-title">Treasury position</h2>
                  <dl className="mt-2 text-sm">
                    <div className="lr-kv">
                      <dt>Budget balance</dt>
                      <dd
                        className={
                          (markets.surplus ?? 0) < 0
                            ? "!text-[var(--lr-negative)]"
                            : "!text-[var(--lr-positive)]"
                        }
                      >
                        {formatLorsainCompact(markets.surplus)}
                      </dd>
                    </div>
                    <div className="lr-kv">
                      <dt>Balance, % of GDP</dt>
                      <dd>{formatLorsainPercent(markets.deficitToGdp)}</dd>
                    </div>
                    <div className="lr-kv">
                      <dt>Debt to GDP</dt>
                      <dd>{formatLorsainPercent(pulse.credit.debtToGdpRatio)}</dd>
                    </div>
                    <div className="lr-kv">
                      <dt>Primary balance</dt>
                      <dd>{formatLorsainPercent(pulse.credit.primaryBalancePct)}</dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link href="/country/ter/budget" className="lr-btn lr-btn-primary lr-btn-sm">
                      Open budget
                    </Link>
                    <Link href="/country/ter/budget/appropriations" className="lr-btn lr-btn-sm">
                      Appropriations
                    </Link>
                  </div>
                </section>

                <section className="lr-card lr-card-pad">
                  <h2 className="lr-section-title">Capital and exchange</h2>
                  <dl className="mt-2 text-sm">
                    <div className="lr-kv">
                      <dt>Stock market capitalization</dt>
                      <dd>{formatLorsainCompact(markets.stockMarketCap)}</dd>
                    </div>
                    <div className="lr-kv">
                      <dt>Exchange</dt>
                      <dd>{markets.exchangeName ?? "Not established"}</dd>
                    </div>
                    <div className="lr-kv">
                      <dt>Central Bank chair</dt>
                      <dd>{markets.chairName ?? "Vacant"}</dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      href="/country/ter/stockmarket"
                      className="lr-btn lr-btn-primary lr-btn-sm"
                    >
                      Stock market
                    </Link>
                    <Link href="/country/ter/central-bank" className="lr-btn lr-btn-sm">
                      Monetary policy
                    </Link>
                  </div>
                </section>

                {data.stateOwnership && data.stateOwnership.status.tier !== "none" ? (
                  <section className="lr-card lr-card-pad">
                    <h2 className="lr-section-title">State ownership</h2>
                    <p className="lr-stat-value mt-1.5">
                      {Math.round(data.stateOwnership.concentration)}%
                    </p>
                    <p className="mt-1 text-sm font-medium">
                      {data.stateOwnership.status.label} concentration
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--lr-muted)]">
                      Share of corporate revenue earned by state-owned companies.
                    </p>
                    <Link
                      href="/country/ter/state-ownership"
                      className="lr-link mt-3 inline-block text-xs font-semibold"
                    >
                      State ownership register
                    </Link>
                  </section>
                ) : null}

                <section className="lr-card lr-card-pad">
                  <h2 className="lr-section-title">Government finances</h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
                    Tax policy, appropriations, the civil service and public contracts are
                    administered through the Ministry of Finance and the National Assembly.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href="/government" className="lr-btn lr-btn-sm">
                      The Government
                    </Link>
                    <Link href="/country/ter/policy" className="lr-btn lr-btn-sm">
                      Policy centre
                    </Link>
                    <Link href="/country/ter/metrics" className="lr-btn lr-btn-ghost lr-btn-sm">
                      National metrics
                    </Link>
                  </div>
                </section>
              </aside>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
