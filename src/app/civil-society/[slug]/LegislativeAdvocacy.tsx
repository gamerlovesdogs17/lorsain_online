"use client";

import { modeLabel, stanceLabel, type ProfileAction, type ProfileResponse } from "./profileShared";
import { displayDomesticCurrencyText } from "@/lib/currency/lorsainCurrency";

export function LegislativeAdvocacy({
  data,
  busy,
  postAction,
}: {
  data: ProfileResponse;
  busy: boolean;
  postAction: ProfileAction;
}) {
  const relevantBills = [
    ...data.billOptions.filter((bill) => bill.relevant),
    ...data.billOptions.filter((bill) => !bill.relevant),
  ].slice(0, 10);

  return (
    <div className="mt-4 border-t border-[var(--lr-divider)] pt-4">
      <h3 className="text-base font-semibold">Legislative advocacy</h3>
      {relevantBills.length === 0 ? (
        <p className="mt-1 text-sm text-[var(--lr-muted)]">
          No active or recently enacted bills are available to evaluate.
        </p>
      ) : (
        <div className="mt-2 space-y-2">
          {relevantBills.map((bill) => (
            <article key={bill.id} className="rounded border border-[var(--lr-divider)] p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    {displayDomesticCurrencyText(bill.title, "TER")}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--lr-muted)]">
                    {bill.sponsorName} · {modeLabel(bill.status)} ·{" "}
                    {bill.issues.join(", ") || "General legislation"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="lr-status">{stanceLabel(bill.stance)}</span>
                  {bill.relevant ? (
                    <span className="lr-status lr-status-accent">Priority bill</span>
                  ) : null}
                </div>
              </div>
              {bill.summary ? (
                <p className="mt-1 text-xs leading-relaxed text-[var(--lr-muted)]">
                  {displayDomesticCurrencyText(bill.summary, "TER")}
                </p>
              ) : null}
              <button
                type="button"
                className="lr-btn lr-btn-sm mt-2"
                disabled={busy}
                onClick={() =>
                  void postAction(
                    { action: "bill_advocacy", billId: bill.id },
                    `Advocacy recorded on "${displayDomesticCurrencyText(bill.title, "TER")}" as ${stanceLabel(bill.stance).toLowerCase()}.`
                  )
                }
              >
                Advocate organization&apos;s position
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
