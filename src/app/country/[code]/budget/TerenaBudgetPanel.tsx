"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useGameEvents } from "@/hooks/useGameEvents";
import { formatCurrencyCompactChip } from "@/lib/utils/formattersCore";
import { displayDomesticCurrencyText } from "@/lib/currency/lorsainCurrency";

const money = (value: number) => formatCurrencyCompactChip(value, "Ŧ");

type PurposeRow = {
  purpose: string;
  label: string;
  percent: number;
  annualCeiling: number;
  appropriated: number;
  committed: number;
  accrued: number;
  paid: number;
  outstanding: number;
  available: number;
  floorPercent: number;
  overcommitted: boolean;
};

type BudgetView = {
  turn: number;
  periodStart: number;
  nextPeriodStart: number;
  treasuryCashLocal: number;
  activeLaw: {
    billId: string;
    kind: string;
    periodStart: number;
    effectiveTurn: number;
    through: number;
  } | null;
  rows: PurposeRow[];
  totals: {
    appropriated: number;
    committed: number;
    accrued: number;
    paid: number;
    outstanding: number;
    available: number;
    overcommitted: boolean;
  };
  obligations: Array<{
    obligationId: string | null;
    turn: number;
    amount: number;
    shortfall: number;
    source: string;
    purpose: string | null;
    purposeLabels: string[];
  }>;
  procurements: Array<{
    orderId: string;
    periodStart: number;
    purpose: string;
    purposeLabel: string;
    title: string;
    amount: number;
    counterparty: { kind: string; accountId?: string; name: string };
    status: "committed" | "outstanding" | "paid" | "cancelled";
    authorizedByName: string;
    authorizedTurn: number;
    paidTurn?: number;
  }>;
  proposals: Array<{
    billId: string;
    title: string;
    summary: string;
    status: string;
    awaitingSpeaker: boolean;
    periodStart: number | null;
    sponsorName: string;
    votesFor: number;
    votesAgainst: number;
    votesAbstain: number;
    lines: Array<{ purpose: string; label: string; percent: number }>;
    href: string;
  }>;
  counterparties: Array<{ accountId: string; label: string }>;
  viewer: {
    authenticated: boolean;
    name: string | null;
    isPresident: boolean;
    isFinanceMinister: boolean;
    isAssemblyMember: boolean;
    spendPurposes: string[];
    billPurposes: string[];
    canFileMeasure: boolean;
    canSpend: boolean;
  };
};

const unitClass =
  "rounded-lg border border-card-border bg-background px-2 py-1 font-mono text-body-sm text-foreground tabular-nums focus:border-primary focus:outline-none";
const buttonClass =
  "rounded-lg bg-primary px-3 py-1.5 text-body-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButtonClass =
  "rounded-lg border border-card-border bg-card px-3 py-1.5 text-body-sm font-semibold text-foreground disabled:cursor-not-allowed disabled:opacity-50";

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-heading font-semibold text-foreground">{title}</h2>
        {note ? <span className="text-body-sm text-muted-foreground">{note}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-body-sm text-muted-foreground">{label}</div>
      <div className="font-mono text-body font-bold tabular-nums text-foreground">{value}</div>
    </div>
  );
}

const STATUS_LABELS: Record<string, string> = {
  committed: "Committed",
  outstanding: "Outstanding",
  paid: "Paid",
  cancelled: "Cancelled",
};

const SOURCE_LABELS: Record<string, string> = {
  recurring_primary: "Recurring public services",
  market_advance: "Treasury advance",
  procurement: "Procurement order",
};

const BILL_STATUS_LABELS: Record<string, string> = {
  proposed: "Awaiting Speaker scheduling",
  active: "Voting open",
  passed_origin: "Passed the Assembly",
  enrolled: "Awaiting presidential assent",
  signed: "Signed into law",
  vetoed: "Vetoed",
  failed: "Failed",
  withdrawn: "Withdrawn",
};

export function TerenaBudgetPanel({ countryId }: { countryId: string }) {
  const [view, setView] = useState<BudgetView | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [billKind, setBillKind] = useState("amendment");
  const [percentInputs, setPercentInputs] = useState<Record<string, string>>({});
  const [procurementPurpose, setProcurementPurpose] = useState("");
  const [procurementTitle, setProcurementTitle] = useState("");
  const [procurementAmount, setProcurementAmount] = useState("");
  const [counterparty, setCounterparty] = useState("background");
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  useGameEvents(reload, ["turn_complete", "bill_enacted"]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch(`/api/country/${countryId.toLowerCase()}/budget/governance`, {
          cache: "no-store",
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error || "Could not load the budget.");
        if (!active) return;
        setView(body as BudgetView);
        setError("");
        setProcurementPurpose(
          (current) => current || (body as BudgetView).viewer.spendPurposes[0] || ""
        );
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load the budget.");
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [countryId, revision]);

  async function post(body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch(`/api/country/${countryId.toLowerCase()}/budget/governance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) {
        setError(typeof result.error === "string" ? result.error : "The request was refused.");
        return null;
      }
      reload();
      return result;
    } catch {
      setError("The request did not reach the server.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function submitBill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!view) return;
    const lines = view.viewer.billPurposes.flatMap((purpose) => {
      const raw = percentInputs[purpose];
      if (raw === undefined || raw.trim() === "") return [];
      const value = Number(raw);
      if (!Number.isInteger(value) || value < 0 || value > 100) return [];
      return [{ purpose, percent: value }];
    });
    if (!lines.length) {
      setError("Enter a whole percentage from 0 to 100 for at least one purpose.");
      return;
    }
    const result = await post({ action: "file_bill", kind: billKind, lines });
    if (result) {
      setNotice("The budget measure was filed with the Assembly.");
      setPercentInputs({});
    }
  }

  async function submitProcurement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(procurementAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a positive procurement amount.");
      return;
    }
    const counterpartyBody = counterparty.startsWith("buyer:")
      ? { kind: "publicBuyer", accountId: counterparty.slice("buyer:".length) }
      : { kind: "background" };
    const result = await post({
      action: "authorize_procurement",
      purpose: procurementPurpose,
      title: procurementTitle.trim(),
      amount,
      counterparty: counterpartyBody,
    });
    if (result) {
      setNotice("The procurement commitment was recorded. Confirm delivery to pay it.");
      setProcurementTitle("");
      setProcurementAmount("");
    }
  }

  async function orderAction(orderId: string, action: "pay_procurement" | "cancel_procurement") {
    const result = await post({ action, orderId });
    if (!result) return;
    if (action === "cancel_procurement") {
      setNotice("The commitment was cancelled.");
      return;
    }
    setNotice(
      result.paymentStatus === "outstanding"
        ? typeof result.message === "string"
          ? result.message
          : "The payment remains an outstanding obligation."
        : "The procurement was delivered and paid."
    );
  }

  if (!view && !error) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <div className="rounded-xl border border-border bg-card px-5 py-4 text-body-sm text-muted-foreground">
          Loading budget and spending.
        </div>
      </div>
    );
  }
  if (!view) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <div
          role="alert"
          className="rounded-xl border border-error/40 bg-error/10 px-5 py-4 text-body-sm text-error"
        >
          {error}
        </div>
      </div>
    );
  }

  const spendPurposes = view.viewer.spendPurposes;
  const billPurposes = view.viewer.billPurposes;
  const periodEnd = view.activeLaw?.through ?? view.nextPeriodStart - 1;
  const canActOn = (purpose: string) => spendPurposes.includes(purpose);

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 pb-8 sm:px-6 lg:px-8">
      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-error/40 bg-error/10 px-4 py-3 text-body-sm text-error"
        >
          {error}
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-body-sm text-foreground"
        >
          {notice}
        </div>
      ) : null}

      <Card
        title="Budget and spending"
        note={`Fiscal period ${view.periodStart} to ${periodEnd}, turn ${view.turn}`}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Metric label="Treasury cash" value={money(view.treasuryCashLocal)} />
          <Metric label="Appropriated" value={money(view.totals.appropriated)} />
          <Metric label="Committed" value={money(view.totals.committed)} />
          <Metric label="Paid" value={money(view.totals.paid)} />
          <Metric label="Outstanding" value={money(view.totals.outstanding)} />
        </div>
        {!view.activeLaw ? (
          <p className="text-body-sm text-muted-foreground">
            No enacted appropriation is active for this period. The Assembly must pass an annual
            funding bill before spending can be authorized.
          </p>
        ) : (
          <p className="text-body-sm text-muted-foreground">
            Current authority comes from{" "}
            <Link className="underline" href={`/congress/bills/${view.activeLaw.billId}`}>
              the enacted annual appropriation
            </Link>
            . Available authority is the enacted limit minus accrued and committed amounts.
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-body-sm">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-2 pr-3 font-semibold">Purpose</th>
                <th className="py-2 pr-3 font-semibold">Limit</th>
                <th className="py-2 pr-3 font-semibold">Appropriated</th>
                <th className="py-2 pr-3 font-semibold">Committed</th>
                <th className="py-2 pr-3 font-semibold">Accrued</th>
                <th className="py-2 pr-3 font-semibold">Paid</th>
                <th className="py-2 pr-3 font-semibold">Outstanding</th>
                <th className="py-2 pr-3 font-semibold">Available</th>
              </tr>
            </thead>
            <tbody>
              {view.rows.map((row) => (
                <tr key={row.purpose} className="border-b border-border/60 last:border-b-0">
                  <th scope="row" className="py-2 pr-3 text-left font-semibold text-foreground">
                    {row.label}
                  </th>
                  <td className="py-2 pr-3 font-mono tabular-nums">{row.percent}%</td>
                  <td className="py-2 pr-3 font-mono tabular-nums">{money(row.appropriated)}</td>
                  <td className="py-2 pr-3 font-mono tabular-nums">{money(row.committed)}</td>
                  <td className="py-2 pr-3 font-mono tabular-nums">{money(row.accrued)}</td>
                  <td className="py-2 pr-3 font-mono tabular-nums">{money(row.paid)}</td>
                  <td className="py-2 pr-3 font-mono tabular-nums">{money(row.outstanding)}</td>
                  <td className="py-2 pr-3 font-mono tabular-nums">{money(row.available)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border font-semibold">
                <td className="py-2 pr-3">Total</td>
                <td className="py-2 pr-3" />
                <td className="py-2 pr-3 font-mono tabular-nums">
                  {money(view.totals.appropriated)}
                </td>
                <td className="py-2 pr-3 font-mono tabular-nums">{money(view.totals.committed)}</td>
                <td className="py-2 pr-3 font-mono tabular-nums">{money(view.totals.accrued)}</td>
                <td className="py-2 pr-3 font-mono tabular-nums">{money(view.totals.paid)}</td>
                <td className="py-2 pr-3 font-mono tabular-nums">
                  {money(view.totals.outstanding)}
                </td>
                <td className="py-2 pr-3 font-mono tabular-nums">{money(view.totals.available)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="text-body-sm text-muted-foreground">
          Accrued spending equals paid amounts plus outstanding obligations. Committed amounts are
          authorized orders awaiting delivery and payment. Limits are percentages of the statutory
          annual purpose ceilings.
        </p>
      </Card>

      <Card title="Budget measures" note="Filed through the Terena Assembly">
        {view.viewer.authenticated ? (
          view.viewer.canFileMeasure ? (
            <form className="space-y-3" onSubmit={submitBill}>
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-body-sm text-muted-foreground">
                  Measure
                  <select
                    className={`${unitClass} ml-2`}
                    value={billKind}
                    onChange={(event) => setBillKind(event.target.value)}
                  >
                    <option value="budget">Next period budget</option>
                    <option value="supplementary">Additional appropriation</option>
                    <option value="amendment">Budget amendment</option>
                    <option value="reduction">Expenditure reduction</option>
                  </select>
                </label>
                <span className="text-body-sm text-muted-foreground">
                  {billKind === "budget"
                    ? `Next period starts at turn ${view.nextPeriodStart}.`
                    : `Changes apply to the current period starting at turn ${view.periodStart}.`}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {billPurposes.map((purpose) => {
                  const row = view.rows.find((entry) => entry.purpose === purpose);
                  if (!row) return null;
                  return (
                    <label key={purpose} className="space-y-1 text-body-sm">
                      <span className="block font-semibold text-foreground">{row.label}</span>
                      <span className="block text-muted-foreground">
                        Current {row.percent}% · minimum {row.floorPercent}%
                      </span>
                      <input
                        className={`${unitClass} w-full`}
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        placeholder={String(row.percent)}
                        value={percentInputs[purpose] ?? ""}
                        onChange={(event) =>
                          setPercentInputs((prev) => ({
                            ...prev,
                            [purpose]: event.target.value,
                          }))
                        }
                      />
                    </label>
                  );
                })}
              </div>
              <p className="text-body-sm text-muted-foreground">
                Leave a purpose blank to keep its current limit. Enter a whole percentage from 0 to
                100. Additional appropriations raise a purpose limit that is below its statutory
                ceiling, such as after an earlier reduction. The Assembly votes on every measure and
                the President must sign it before it changes spending authority.
              </p>
              <button className={buttonClass} type="submit" disabled={busy}>
                File budget measure
              </button>
            </form>
          ) : (
            <p className="text-body-sm text-muted-foreground">
              Only the President, the finance minister, a responsible minister or a seated Assembly
              member can file a budget measure.
            </p>
          )
        ) : (
          <p className="text-body-sm text-muted-foreground">
            <Link
              className="underline"
              href={`/login?returnTo=/country/${countryId.toLowerCase()}/budget`}
            >
              Sign in
            </Link>{" "}
            as an officeholder to propose budgets, amendments and expenditure reductions.
          </p>
        )}
        <div className="space-y-2">
          {view.proposals.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">No budget bills have been filed.</p>
          ) : (
            <ul className="space-y-2">
              {view.proposals.map((bill) => (
                <li
                  key={bill.billId}
                  className="rounded-lg border border-border px-3 py-2 text-body-sm"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <Link className="font-semibold text-foreground underline" href={bill.href}>
                      {displayDomesticCurrencyText(bill.title, countryId)}
                    </Link>
                    <span className="text-muted-foreground">
                      {bill.awaitingSpeaker
                        ? BILL_STATUS_LABELS.proposed
                        : (BILL_STATUS_LABELS[bill.status] ?? bill.status)}
                    </span>
                  </div>
                  <div className="mt-1 text-muted-foreground">
                    {bill.sponsorName} · period {bill.periodStart ?? "unknown"}
                    {bill.lines.length
                      ? ` · ${bill.lines.map((line) => `${line.label} ${line.percent}%`).join(", ")}`
                      : ""}
                  </div>
                  {bill.votesFor + bill.votesAgainst + bill.votesAbstain > 0 ? (
                    <div className="mt-1 text-muted-foreground">
                      Votes: {bill.votesFor} for, {bill.votesAgainst} against, {bill.votesAbstain}{" "}
                      abstaining
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <Card title="Procurement commitments" note="Orders and payments against enacted authority">
        {view.viewer.authenticated && view.viewer.canSpend ? (
          <form className="space-y-3" onSubmit={submitProcurement}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1 text-body-sm">
                <span className="block font-semibold text-foreground">Purpose</span>
                <select
                  className={`${unitClass} w-full`}
                  value={procurementPurpose}
                  onChange={(event) => setProcurementPurpose(event.target.value)}
                >
                  {spendPurposes.map((purpose) => (
                    <option key={purpose} value={purpose}>
                      {view.rows.find((row) => row.purpose === purpose)?.label ?? purpose}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-body-sm">
                <span className="block font-semibold text-foreground">Description</span>
                <input
                  className={`${unitClass} w-full`}
                  type="text"
                  minLength={2}
                  maxLength={120}
                  required
                  value={procurementTitle}
                  onChange={(event) => setProcurementTitle(event.target.value)}
                  placeholder="What is being purchased"
                />
              </label>
              <label className="space-y-1 text-body-sm">
                <span className="block font-semibold text-foreground">Amount (Ŧ)</span>
                <input
                  className={`${unitClass} w-full`}
                  type="number"
                  min={0.01}
                  step="0.01"
                  required
                  value={procurementAmount}
                  onChange={(event) => setProcurementAmount(event.target.value)}
                />
              </label>
              <label className="space-y-1 text-body-sm">
                <span className="block font-semibold text-foreground">Counterparty</span>
                <select
                  className={`${unitClass} w-full`}
                  value={counterparty}
                  onChange={(event) => setCounterparty(event.target.value)}
                >
                  <option value="background">Background suppliers</option>
                  {view.counterparties.map((account) => (
                    <option key={account.accountId} value={`buyer:${account.accountId}`}>
                      {account.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="text-body-sm text-muted-foreground">
              A commitment reserves part of the purpose limit. Confirm delivery to pay it from
              treasury cash. If cash is short, the payment is recorded as an outstanding obligation.
            </p>
            <button className={buttonClass} type="submit" disabled={busy}>
              Authorize procurement
            </button>
          </form>
        ) : view.viewer.authenticated ? (
          <p className="text-body-sm text-muted-foreground">
            Your office cannot authorize procurement. Responsible ministers authorize orders for
            their own purposes.
          </p>
        ) : (
          <p className="text-body-sm text-muted-foreground">
            Sign in as a responsible minister to authorize procurement or pay an order.
          </p>
        )}
        <div className="overflow-x-auto">
          {view.procurements.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">
              No procurement orders have been recorded.
            </p>
          ) : (
            <table className="w-full min-w-[720px] text-left text-body-sm">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 pr-3 font-semibold">Order</th>
                  <th className="py-2 pr-3 font-semibold">Purpose</th>
                  <th className="py-2 pr-3 font-semibold">Counterparty</th>
                  <th className="py-2 pr-3 font-semibold">Amount</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 pr-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {view.procurements.map((order) => (
                  <tr key={order.orderId} className="border-b border-border/60 last:border-b-0">
                    <td className="py-2 pr-3">
                      <div className="font-semibold text-foreground">
                        {displayDomesticCurrencyText(order.title, countryId)}
                      </div>
                      <div className="text-muted-foreground">
                        Authorized by {order.authorizedByName}, turn {order.authorizedTurn}
                      </div>
                    </td>
                    <td className="py-2 pr-3">{order.purposeLabel}</td>
                    <td className="py-2 pr-3">{order.counterparty.name}</td>
                    <td className="py-2 pr-3 font-mono tabular-nums">{money(order.amount)}</td>
                    <td className="py-2 pr-3">{STATUS_LABELS[order.status] ?? order.status}</td>
                    <td className="py-2 pr-3">
                      {order.status === "committed" || order.status === "outstanding" ? (
                        canActOn(order.purpose) ? (
                          <div className="flex flex-wrap gap-2">
                            <button
                              className={secondaryButtonClass}
                              type="button"
                              disabled={busy}
                              onClick={() => void orderAction(order.orderId, "pay_procurement")}
                            >
                              {order.status === "committed"
                                ? "Record delivery and pay"
                                : "Pay outstanding balance"}
                            </button>
                            {order.status === "committed" ? (
                              <button
                                className={secondaryButtonClass}
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void orderAction(order.orderId, "cancel_procurement")
                                }
                              >
                                Cancel
                              </button>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">Responsible minister acts</span>
                        )
                      ) : (
                        <span className="text-muted-foreground">
                          {order.status === "paid" && order.paidTurn
                            ? `Paid at turn ${order.paidTurn}`
                            : "Closed"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      <Card
        title="Outstanding obligations"
        note={`${money(view.totals.outstanding)} total for this period`}
      >
        {view.obligations.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">
            No unpaid obligations are recorded for this period.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-body-sm">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 pr-3 font-semibold">Source</th>
                  <th className="py-2 pr-3 font-semibold">Purpose</th>
                  <th className="py-2 pr-3 font-semibold">Recorded turn</th>
                  <th className="py-2 pr-3 font-semibold">Amount</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {view.obligations.map((row, index) => (
                  <tr
                    key={`${row.obligationId ?? row.turn}-${index}`}
                    className="border-b border-border/60 last:border-b-0"
                  >
                    <td className="py-2 pr-3">{SOURCE_LABELS[row.source] ?? row.source}</td>
                    <td className="py-2 pr-3">
                      {row.purposeLabels.length ? row.purposeLabels.join(", ") : "Shared services"}
                    </td>
                    <td className="py-2 pr-3 font-mono tabular-nums">{row.turn}</td>
                    <td className="py-2 pr-3 font-mono tabular-nums">{money(row.amount)}</td>
                    <td className="py-2 pr-3">Outstanding</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-body-sm text-muted-foreground">
          These obligations are included in the Outstanding column above. Treasury cash was
          insufficient when they came due or when payment was attempted.
        </p>
      </Card>
    </div>
  );
}
