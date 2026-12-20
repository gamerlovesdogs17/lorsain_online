"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  formatLorsain,
  formatLorsainCompact,
  formatLorsainMillions,
  formatLorsainNumber,
  formatLorsainPercent,
} from "@/lib/currency/lorsainCurrency";

type HistoryPoint = { turn: number; value?: number; rate?: number };
type Sector = { type: string; label: string; totalMarketAnchor: number; ownedPercent: number; largestState?: { stateName: string } | null; avgGrowth?: number | null };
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
  stateOwnership?: { concentration: number; status: { label: string; note?: string; tier?: string } };
  plannedEconomy?: unknown;
  history?: HistoryPoint[];
};

async function getOutlook(): Promise<Outlook | null> {
  try {
    const res = await fetch("/api/country/ter/economy", { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as Outlook;
  } catch {
    return null;
  }
}

function Stat({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "gold" | "up" | "down" }) {
  return (
    <div className="lr-stat">
      <p className="lr-label">{label}</p>
      <p className={`lr-stat-value mt-1.5 ${tone === "gold" ? "!text-[#c9a227]" : tone === "down" ? "!text-[#e08a8a]" : tone === "up" ? "!text-[#86c9a0]" : ""}`}>
        {value}
      </p>
      {note ? <p className="mt-1.5 text-xs leading-snug text-[var(--muted)]">{note}</p> : null}
    </div>
  );
}

export function EconomyClient() {
  const [data, setData] = useState<Outlook | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    getOutlook().then((result) => {
      if (cancelled) return;
      setData(result);
      setStatus(result ? "ready" : "error");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const pulse = data?.pulse;
  const real = data?.realEconomy;
  const markets = data?.markets;
  const sectors = [...(data?.sectorMix ?? [])].sort((a, b) => b.totalMarketAnchor - a.totalMarketAnchor);
  const totalSectorMarket = sectors.reduce((sum, sector) => sum + sector.totalMarketAnchor, 0) || 1;

  return (
    <div className="lr-page">
      <div className="lr-container py-8 md:py-10">
        <header className="lr-banner lr-banner-pad">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="lr-eyebrow">Republic of Terena · National accounts</p>
              <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-[2.3rem] font-semibold leading-tight text-[#f4f7fb] md:text-[3rem]">
                The National Economy
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#c5d0e0]">
                Output, prices, employment, public finances and the markets of Terena. National
                figures update as the simulation clock advances. All amounts are in Terenan marks (Ŧ).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/country/ter/economy" className="lr-btn lr-btn-sm">Detailed economic outlook</Link>
              <Link href="/country/ter/budget" className="lr-btn lr-btn-sm">Federal budget</Link>
              <Link href="/country/ter/central-bank" className="lr-btn lr-btn-sm">Central Bank</Link>
            </div>
          </div>
        </header>

        {status === "loading" ? (
          <div className="lr-empty mt-5 !p-10">Loading the national accounts...</div>
        ) : status === "error" || !data || !pulse || !real || !markets ? (
          <div className="lr-empty mt-5 !p-10">
            The national accounts did not load. The server may be busy processing a turn. Reload to try again.
          </div>
        ) : (
          <>
            <section className="mt-5">
              <p className="lr-eyebrow mb-3">Economic pulse · Turn {data.currentTurn}</p>
              <div className="lr-grid lr-grid-4">
                <Stat
                  label="Gross domestic product"
                  value={formatLorsainMillions(pulse.gdpMillions)}
                  note={`${formatLorsain(pulse.gdpPerCapita)} per person`}
                  tone="gold"
                />
                <Stat
                  label="GDP growth"
                  value={formatLorsainPercent(pulse.gdpGrowth.value)}
                  note="Central Bank national figure"
                  tone={(pulse.gdpGrowth.value ?? 0) >= 0 ? "up" : "down"}
                />
                <Stat
                  label="Inflation"
                  value={formatLorsainPercent(pulse.inflation.value)}
                  note={`Target ${formatLorsainPercent(pulse.inflation.target)}`}
                  tone={(pulse.inflation.value ?? 0) > pulse.inflation.target ? "down" : undefined}
                />
                <Stat
                  label="Prime rate"
                  value={formatLorsainPercent(pulse.primeRate.value)}
                  note={`Neutral ${formatLorsainPercent(pulse.primeRate.neutral)}${
                    pulse.primeRate.heldTurns != null ? ` · held ${pulse.primeRate.heldTurns} turns` : ""
                  }`}
                />
              </div>
            </section>

            <div className="lr-split mt-5">
              <div className="space-y-5">
                <section className="lr-card lr-card-pad">
                  <p className="lr-eyebrow">Real economy</p>
                  <h2 className="lr-section-title mt-1">Households and work</h2>
                  <div className="lr-grid lr-grid-3 mt-4">
                    <Stat
                      label="Unemployment"
                      value={formatLorsainPercent(real.unemployment.value)}
                      note={real.unemployment.trend != null ? `Trend ${real.unemployment.trend > 0 ? "+" : ""}${formatLorsainNumber(real.unemployment.trend, 2)}` : undefined}
                    />
                    <Stat
                      label="Median income"
                      value={real.medianIncome.value != null ? formatLorsain(real.medianIncome.value) : "No data"}
                      note={real.realMedianIncome != null ? `${formatLorsain(real.realMedianIncome)} in purchasing power` : undefined}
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
                      tone="gold"
                    />
                  </div>
                </section>

                <section className="lr-card lr-card-pad">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="lr-eyebrow">Sector mix</p>
                      <h2 className="lr-section-title mt-1">The national market</h2>
                    </div>
                    <Link href="/country/ter/economy" className="lr-link text-xs font-semibold">Sector board →</Link>
                  </div>
                  {sectors.length === 0 ? (
                    <div className="lr-empty mt-4">No sector market data is available for Terena yet.</div>
                  ) : (
                    <div className="mt-4 space-y-3.5">
                      {sectors.map((sector) => (
                        <div key={sector.type} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1">
                          <div>
                            <p className="text-sm font-semibold">{sector.label}</p>
                            <p className="text-xs text-[var(--muted)]">
                              {sector.largestState ? `Largest market: ${sector.largestState.stateName}` : "National market"}
                              {sector.avgGrowth != null ? ` · growth ${formatLorsainPercent(sector.avgGrowth)}` : ""}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-semibold tabular-nums">{formatLorsainCompact(sector.totalMarketAnchor)}</p>
                            <p className="text-xs text-[var(--muted)]">{formatLorsainPercent(sector.ownedPercent, 0)} corporate</p>
                          </div>
                          <div className="col-span-2 lr-bar-track">
                            <div
                              className="lr-bar-fill"
                              style={{
                                width: `${Math.max(3, (sector.totalMarketAnchor / totalSectorMarket) * 100)}%`,
                                background: "linear-gradient(90deg,#315f92,#c9a227)",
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
                  <p className="lr-eyebrow">Government finances</p>
                  <h2 className="lr-section-title mt-1 !text-[1.2rem]">Treasury position</h2>
                  <dl className="mt-4 space-y-3 text-sm">
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[var(--muted)]">Budget balance</dt>
                      <dd className={`font-semibold tabular-nums ${(markets.surplus ?? 0) < 0 ? "text-[#e08a8a]" : "text-[#86c9a0]"}`}>
                        {markets.surplus != null ? formatLorsainCompact(markets.surplus) : "No data"}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[var(--muted)]">Balance, % of GDP</dt>
                      <dd className="font-semibold tabular-nums">{formatLorsainPercent(markets.deficitToGdp)}</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[var(--muted)]">Debt to GDP</dt>
                      <dd className="font-semibold tabular-nums">{formatLorsainPercent(pulse.credit.debtToGdpRatio)}</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[var(--muted)]">Primary balance</dt>
                      <dd className="font-semibold tabular-nums">{formatLorsainPercent(pulse.credit.primaryBalancePct)}</dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link href="/country/ter/budget" className="lr-btn lr-btn-steel lr-btn-sm">Open budget</Link>
                    <Link href="/country/ter/budget/appropriations" className="lr-btn lr-btn-sm">Appropriations</Link>
                  </div>
                </section>

                <section className="lr-card lr-card-pad">
                  <p className="lr-eyebrow">Markets</p>
                  <h2 className="lr-section-title mt-1 !text-[1.2rem]">Capital and exchange</h2>
                  <dl className="mt-4 space-y-3 text-sm">
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[var(--muted)]">Stock market capitalization</dt>
                      <dd className="font-semibold tabular-nums">
                        {markets.stockMarketCap != null ? formatLorsainCompact(markets.stockMarketCap) : "No data"}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[var(--muted)]">Exchange</dt>
                      <dd className="font-semibold">{markets.exchangeName ?? "Not established"}</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[var(--muted)]">Central Bank chair</dt>
                      <dd className="font-semibold">{markets.chairName ?? "Vacant"}</dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link href="/country/ter/stockmarket" className="lr-btn lr-btn-steel lr-btn-sm">Stock market</Link>
                    <Link href="/country/ter/central-bank" className="lr-btn lr-btn-sm">Monetary policy</Link>
                  </div>
                </section>

                {data.stateOwnership && data.stateOwnership.status.tier !== "none" ? (
                  <section className="lr-card lr-card-pad">
                    <p className="lr-eyebrow">State ownership</p>
                    <p className="lr-stat-value mt-1.5">{Math.round(data.stateOwnership.concentration)}%</p>
                    <p className="mt-1 text-sm font-semibold">{data.stateOwnership.status.label} concentration</p>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
                      Share of corporate revenue earned by state-owned companies.
                    </p>
                    <Link href="/country/ter/state-ownership" className="lr-link mt-3 inline-block text-xs font-semibold">State ownership register →</Link>
                  </section>
                ) : null}

                <section className="lr-card lr-card-pad">
                  <p className="lr-eyebrow">Government finances</p>
                  <h2 className="lr-section-title mt-1 !text-[1.2rem]">Departments and agencies</h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                    Tax policy, appropriations, the civil service and public contracts are
                    administered through the Ministry of Finance and the National Assembly.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href="/government" className="lr-btn lr-btn-sm">The Government</Link>
                    <Link href="/country/ter/policy" className="lr-btn lr-btn-sm">Policy centre</Link>
                    <Link href="/country/ter/metrics" className="lr-btn lr-btn-ghost lr-btn-sm">National metrics</Link>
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
