"use client";

import { useState } from "react";
import { formatLorsain, formatLorsainCompact } from "@/lib/currency/lorsainCurrency";

export function ContributionBox({
  busy,
  onContribute,
}: {
  busy: boolean;
  onContribute: (amount: number) => Promise<boolean>;
}) {
  const [amount, setAmount] = useState("500");
  const parsed = Number(amount);
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded border border-[var(--lr-divider)] p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!Number.isFinite(parsed) || parsed < 100) return;
        await onContribute(Math.round(parsed));
      }}
    >
      <label className="text-xs text-[var(--lr-muted)]">
        Personal contribution
        <input
          className="lr-input mt-1 w-40"
          type="number"
          min={100}
          max={25_000_000}
          step={50}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
      </label>
      <button
        type="submit"
        className="lr-btn lr-btn-sm"
        disabled={busy || !Number.isFinite(parsed) || parsed < 100}
      >
        Contribute
      </button>
      <p className="w-full text-xs text-[var(--lr-muted)]">
        Transfers personal cash into the organization treasury. Contributions do not buy extra
        influence beyond the bounded organizing capacity rules.
      </p>
    </form>
  );
}

export function CorporateContributionBox({
  corporations,
  busy,
  onSubmit,
}: {
  corporations: Array<{ id: string; name: string; liquidCapital: number }>;
  busy: boolean;
  onSubmit: (corporationId: string, amount: number) => Promise<boolean>;
}) {
  const [corporationId, setCorporationId] = useState(corporations[0]?.id ?? "");
  const [amount, setAmount] = useState("5000");
  const parsed = Number(amount);
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded border border-[var(--lr-divider)] p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!corporationId || !Number.isFinite(parsed) || parsed < 1_000) return;
        await onSubmit(corporationId, Math.round(parsed));
      }}
    >
      <label className="min-w-[190px] flex-1 text-xs text-[var(--lr-muted)]">
        Corporate contribution (chief executive only)
        <select
          className="lr-select mt-1 w-full"
          value={corporationId}
          onChange={(event) => setCorporationId(event.target.value)}
        >
          {corporations.map((corp) => (
            <option key={corp.id} value={corp.id}>
              {corp.name} ({formatLorsainCompact(corp.liquidCapital)} liquid capital)
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-[var(--lr-muted)]">
        Amount
        <input
          className="lr-input mt-1 w-36"
          type="number"
          min={1_000}
          max={10_000_000}
          step={500}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
      </label>
      <button type="submit" className="lr-btn lr-btn-sm" disabled={busy || !corporationId}>
        Authorize contribution
      </button>
      <p className="w-full text-xs text-[var(--lr-muted)]">
        One corporate contribution per corporation per organization each turn. The amount is debited
        from the corporation&apos;s liquid capital and recorded on the public advocacy record.
      </p>
    </form>
  );
}
