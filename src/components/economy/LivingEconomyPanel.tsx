"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useGameEvents } from "@/hooks/useGameEvents";
import type { TerenaLivingEconomyView } from "@/lib/economy/queries/livingEconomy";
import { isTerenaCountry } from "@/lib/countries/ter/countryId";
import { formatPercent, formatCount, formatScore } from "@/lib/ui/numbers";
import { formatCurrencyCompactChip } from "@/lib/utils/formattersCore";

const money = (value: number) => formatCurrencyCompactChip(value, "Ŧ");
const pct = (value: number) => formatPercent(value * 100, 1);
const rate = (value: number) => formatPercent(value, 2);
const count = (value: number) => formatCount(value);
const sectorLabel = (value: string) =>
  value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

function Metric({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-body-sm text-muted">{label}</div>
      <div className="font-mono text-body font-bold tabular-nums text-foreground">{value}</div>
      {note ? <div className="text-body-sm text-muted">{note}</div> : null}
    </div>
  );
}

function SectionCard({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-card-border bg-card px-5 py-4 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="text-body-lg font-bold text-foreground">{title}</h3>
        {note ? <span className="text-body-sm text-muted">{note}</span> : null}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Table({ headers, rows }: { headers: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-body-sm">
        <thead>
          <tr className="border-b border-card-border text-muted">
            {headers.map((header) => (
              <th key={header} className="py-2 pr-3 font-semibold last:pr-0">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-b border-card-border/50 last:border-b-0">
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className={`py-2 pr-3 tabular-nums last:pr-0 ${
                    cellIndex === 0 ? "font-semibold text-foreground" : "font-mono text-foreground"
                  }`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Terena household, business, regional and aggregate bank books. */
export function LivingEconomyPanel({ countryId }: { countryId: string }) {
  const [view, setView] = useState<TerenaLivingEconomyView | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [refreshKey, setRefreshKey] = useState(0);
  useGameEvents(() => setRefreshKey((key) => key + 1), ["turn_complete", "market_tick"]);

  useEffect(() => {
    if (!isTerenaCountry(countryId.toUpperCase())) return;
    let cancelled = false;
    fetch(`/api/country/${countryId.toLowerCase()}/economy/background`, {
      signal: AbortSignal.timeout(20_000),
    })
      .then(async (response) => {
        if (response.status === 404) {
          if (!cancelled) setStatus("missing");
          return;
        }
        if (!response.ok) throw new Error(`${response.status}`);
        const data = (await response.json()) as TerenaLivingEconomyView;
        if (!cancelled) {
          setView(data);
          setStatus("ready");
        }
      })
      .catch(() => {
        if (!cancelled) setStatus((prev) => (prev === "ready" ? "ready" : "error"));
      });
    return () => {
      cancelled = true;
    };
  }, [countryId, refreshKey]);

  if (!isTerenaCountry(countryId.toUpperCase())) return null;
  if (status === "loading") {
    return (
      <div className="rounded-xl border border-card-border bg-card px-5 py-6 text-body-sm text-muted">
        Loading household, business and regional books.
      </div>
    );
  }
  if (status === "missing") {
    return (
      <SectionCard title="Living economy" note="Terena background books">
        <p className="text-body-sm text-muted">
          The living economy books have not been opened for this world yet.
        </p>
      </SectionCard>
    );
  }
  if (status === "error" || !view) {
    return (
      <SectionCard title="Living economy" note="Terena background books">
        <p className="text-body-sm text-muted">
          The household, business and regional books did not load.
        </p>
      </SectionCard>
    );
  }

  const bank = view.bank;
  const households = view.households;
  const avgBusinessRate =
    view.sectors.length > 0
      ? view.sectors.reduce((sum, row) => sum + row.loanRatePercent, 0) / view.sectors.length
      : 0;
  const standingTone =
    bank.capitalStanding === "adequate"
      ? "border-success/30 bg-success/10 text-success"
      : bank.capitalStanding === "restricted"
        ? "border-warning/30 bg-warning/10 text-warning"
        : "border-error/30 bg-error/10 text-error";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-heading font-bold text-foreground">Living economy</h2>
          <p className="text-body-sm text-muted">
            Household, business, regional and aggregate bank books after turn {view.turn} ·
            classification: {view.classification}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-body-sm font-semibold">
          <Link href={view.links.business} className="text-primary hover:underline">
            Companies and markets &rarr;
          </Link>
          <Link href={view.links.budget} className="text-primary hover:underline">
            Budget and appropriations &rarr;
          </Link>
        </div>
      </div>

      <SectionCard
        title="Aggregate commercial bank"
        note="provisional national book, not a chartered bank"
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full border px-2 py-0.5 text-body-sm font-bold capitalize ${standingTone}`}
          >
            {bank.capitalStanding}
          </span>
          <span className="text-body-sm text-muted">
            Capital ratio {pct(bank.liquidity.capitalRatio)} against minimum{" "}
            {pct(bank.liquidity.minimumCapitalRatio)} · reserve ratio{" "}
            {pct(bank.liquidity.reserveRatio)} against minimum{" "}
            {pct(bank.liquidity.minimumReserveRatio)}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Metric
            label="Total assets"
            value={money(
              bank.reservesLocal +
                bank.householdLoansLocal +
                bank.businessLoansLocal -
                bank.loanLossAllowanceLocal +
                bank.sovereignHoldingsLocal
            )}
          />
          <Metric
            label="Deposits"
            value={money(bank.householdDepositsLocal + bank.businessDepositsLocal)}
            note={`households ${money(bank.householdDepositsLocal)} · business ${money(bank.businessDepositsLocal)}`}
          />
          <Metric label="Equity" value={money(bank.equityLocal)} />
          <Metric label="Reserves" value={money(bank.reservesLocal)} />
          <Metric
            label="Central bank borrowing"
            value={money(bank.centralBankBorrowingLocal)}
            note={`currency in circulation ${money(bank.currencyInCirculationLocal)}`}
          />
          <Metric
            label="Household loans"
            value={money(bank.householdLoansLocal)}
            note={`rate ${rate(bank.rates.householdRatePercent)}`}
          />
          <Metric
            label="Business loans"
            value={money(bank.businessLoansLocal)}
            note={`average rate ${rate(avgBusinessRate)}`}
          />
          <Metric
            label="Sovereign holdings"
            value={money(bank.sovereignHoldingsLocal)}
            note={`settled through turn ${view.settlementTurn}`}
          />
          <Metric
            label="Loan loss allowance"
            value={money(bank.loanLossAllowanceLocal)}
            note={`policy rate ${rate(bank.rates.policyRatePercent)}`}
          />
          <Metric
            label="Last turn net income"
            value={money(bank.income.netIncomeLastTurnLocal)}
            note={`deposit rate ${rate(bank.rates.depositRatePercent)}`}
          />
        </div>
        <div className="mt-4 grid gap-2 rounded-lg border border-card-border/70 bg-background/40 p-3 text-body-sm sm:grid-cols-2">
          <div>
            <span className="text-muted">Coupon income last turn: </span>
            <span className="font-mono font-semibold">
              {money(bank.income.sovereignCouponIncomeLastTurnLocal)}
            </span>
          </div>
          <div>
            <span className="text-muted">Principal receipts last turn: </span>
            <span className="font-mono font-semibold">
              {money(bank.income.sovereignPrincipalReceiptsLastTurnLocal)}
            </span>
          </div>
          <div>
            <span className="text-muted">Sovereign purchases last turn: </span>
            <span className="font-mono font-semibold">
              {money(bank.income.sovereignPurchasesLastTurnLocal)}
            </span>
          </div>
          <div>
            <span className="text-muted">Sovereign write-downs last turn: </span>
            <span className="font-mono font-semibold">
              {money(bank.income.sovereignWriteDownLastTurnLocal)}
            </span>
          </div>
          <div>
            <span className="text-muted">New business credit: </span>
            <span className="font-mono font-semibold">
              {money(bank.originationsLastTurnLocal.businessLocal)}
            </span>
          </div>
          <div>
            <span className="text-muted">New household credit: </span>
            <span className="font-mono font-semibold">
              {money(bank.originationsLastTurnLocal.householdLocal)}
            </span>
          </div>
        </div>
        {view.restrictions.length > 0 ? (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-body-sm text-warning">
            {view.restrictions.map((restriction) => (
              <li key={restriction}>{restriction}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-body-sm text-muted">
            No bank lending restrictions are active this turn.
          </p>
        )}
        <p className="mt-2 text-body-sm text-muted">{view.disclosures[0]}</p>
      </SectionCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Households" note="national aggregate, TRN">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Metric label="Employed" value={count(households.employed)} />
            <Metric label="Annual wage bill" value={money(households.annualWageBillLocal)} />
            <Metric label="Deposits" value={money(households.depositsLocal)} />
            <Metric label="Loans" value={money(households.loansLocal)} />
            <Metric
              label="Last wage income"
              value={money(households.lastWageIncomeLocal)}
              note={`mixed income ${money(households.lastMixedIncomeLocal)}`}
            />
            <Metric label="Benefits received" value={money(households.lastBenefitsLocal)} />
            <Metric label="Taxes paid" value={money(households.lastTaxesLocal)} />
            <Metric label="Consumption" value={money(households.lastConsumptionLocal)} />
            <Metric label="Savings" value={money(households.lastSavingsLocal)} />
            <Metric
              label="Loan status"
              value={households.loanStatus}
              note={`arrears ${money(households.arrearsPrincipalLocal + households.arrearsInterestLocal)}`}
            />
            <Metric
              label="Unpaid taxes"
              value={money(households.unpaidTaxesLocal)}
              note="carried forward"
            />
          </div>
          <p className="mt-3 text-body-sm text-muted">
            These are aggregated national household books. A player character has separate personal
            income, savings and credit on their own profile.
          </p>
        </SectionCard>

        <SectionCard title="Business sectors" note="production, sales and cash flow last turn">
          <Table
            headers={[
              "Sector",
              "Employees",
              "Output /yr",
              "Capacity /yr",
              "Revenue",
              "Opex",
              "Net cash",
            ]}
            rows={view.sectors.map((sector) => [
              <span key="sector" className="inline-flex items-center gap-1.5">
                {sectorLabel(sector.sectorType)}
                {sector.wageArrearsLocal > 0 || sector.loanStatus !== "performing" ? (
                  <span className="rounded-full border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[10px] font-bold text-warning">
                    {sector.wageArrearsLocal > 0 ? "wage arrears" : sector.loanStatus}
                  </span>
                ) : null}
              </span>,
              count(sector.employees),
              money(sector.annualValueAddedLocal),
              money(sector.annualCapacityLocal),
              money(sector.revenueLastTurnLocal),
              money(sector.operatingExpensesLastTurnLocal),
              money(sector.netCashFlowLastTurnLocal),
            ])}
          />
          <p className="mt-3 text-body-sm text-muted">{view.disclosures[1]}</p>
        </SectionCard>
      </div>

      <SectionCard title="Regional economy" note="21 regions, provisional aggregate model">
        <Table
          headers={[
            "Region",
            "Conditions",
            "Employed",
            "Last payroll",
            "Last consumption",
            "Annual wages",
            "Business output /yr",
            "Business deposits",
            "Business loans",
            "Household deposits",
            "Household loans",
          ]}
          rows={view.regions.map((region) => [
            region.name,
            <span
              key="conditions"
              className={
                region.conditionsIndex < 95
                  ? "text-warning"
                  : region.conditionsIndex > 105
                    ? "text-success"
                    : ""
              }
            >
              {formatScore(region.conditionsIndex, 1)}
            </span>,
            count(region.employed),
            money(region.lastPayrollLocal),
            money(region.lastConsumptionLocal),
            money(region.annualWageBillLocal),
            money(region.sectorValueAddedLocal),
            money(region.businessDepositsLocal),
            money(region.businessLoansLocal),
            money(region.householdDepositsLocal),
            money(region.householdLoansLocal),
          ])}
        />
        <p className="mt-3 text-body-sm text-muted">
          Regional rows are a provisional aggregate model. The conditions index uses 100 as the
          opening baseline; values below 100 mean weaker regional employment or household deposits.
          Payroll, consumption, sales and credit are allocated to the region where the activity is
          recorded.
        </p>
      </SectionCard>

      <SectionCard title="Recent cycles" note="last recorded turns">
        <Table
          headers={[
            "Turn",
            "Tax received",
            "Primary spending",
            "Payroll paid",
            "Consumption",
            "Investment funded",
            "Wage arrears",
            "Write-downs",
            "Standing",
          ]}
          rows={view.recentCycles
            .slice()
            .reverse()
            .map((cycle) => [
              String(cycle.turn),
              money(cycle.nativeTaxLocal),
              money(cycle.nativePrimarySpentLocal),
              money(cycle.payrollPaidLocal),
              money(cycle.consumptionLocal),
              money(cycle.investmentFundedLocal),
              money(cycle.wageArrearsLocal),
              money(cycle.sovereignWriteDownLocal),
              cycle.capitalStanding,
            ])}
        />
        <p className="mt-3 text-body-sm text-muted">
          Direct settlements such as taxes and primary spending come from native treasury and tax
          processing. Payroll, consumption, investment and credit are the background sector and
          household books.
        </p>
        <p className="mt-1 text-body-sm text-muted">{view.disclosures[2]}</p>
      </SectionCard>
    </div>
  );
}

export default LivingEconomyPanel;
