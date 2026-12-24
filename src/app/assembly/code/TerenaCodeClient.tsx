"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, Search } from "lucide-react";
import type {
  TerenaCodeArea,
  TerenaCodeLaw,
  TerenaCodeRead,
} from "@/lib/countries/ter/legislation/codeRead";

function formatShare(value: number | null): string | null {
  if (value == null) return null;
  const rounded = Math.round(value * 100) / 100;
  return `${rounded}% of GDP`;
}

const TAX_NAMES: Record<string, string> = {
  incomeTax: "income tax",
  domesticCorporateTax: "domestic corporate tax",
  foreignCorporateTax: "foreign corporate tax",
  payrollTax: "payroll tax",
  salesTax: "sales tax",
  tariffs: "tariff",
};

function taxName(taxType: string): string {
  return (
    TAX_NAMES[taxType] ??
    taxType
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/[_-]+/g, " ")
      .toLowerCase()
  );
}

function effectSummary(law: TerenaCodeLaw): string[] {
  if (law.kind === "tax" && law.tax) {
    return [
      `Sets the ${taxName(law.tax.taxType)} rate between ${law.tax.minRate}% and ${law.tax.maxRate}%`,
    ];
  }
  const items: string[] = [];
  for (const target of law.targets) {
    if (target.weight > 0) items.push(`Raises ${target.label.toLowerCase()}`);
    else if (target.weight < 0) items.push(`Lowers ${target.label.toLowerCase()}`);
  }
  const current = law.options.find((option) => option.isCurrent);
  const cost = formatShare(current?.costSharePct ?? null);
  if (cost) items.push(`Spending ${cost}`);
  return items;
}

function optionCostLabel(law: TerenaCodeLaw, index: number): string {
  const option = law.options[index];
  if (!option) return "Unavailable";
  const parts: string[] = [];
  const cost = formatShare(option.costSharePct);
  const revenue = formatShare(option.revenueSharePct);
  if (cost) parts.push(`Costs ${cost}`);
  if (revenue) parts.push(`Raises ${revenue}`);
  if (parts.length === 0) parts.push(index === 0 ? "No public cost" : "Within baseline spending");
  return parts.join(" · ");
}

function LawRow({
  law,
  open,
  onToggle,
}: {
  law: TerenaCodeLaw;
  open: boolean;
  onToggle: () => void;
}) {
  const effects = effectSummary(law);
  return (
    <>
      <tr className={open ? "bg-[var(--lr-surface-muted)]" : undefined}>
        <th scope="row" className="align-top">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className="group flex w-full items-start gap-3 text-left"
          >
            <span className="mt-0.5 text-[var(--lr-accent-ink)]" aria-hidden="true">
              {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </span>
            <span className="min-w-0">
              <span className="block font-semibold text-[var(--lr-ink)]">{law.title}</span>
              <span className="mt-0.5 block text-xs font-normal text-[var(--lr-muted)]">
                {law.kind === "primary"
                  ? "Primary law"
                  : law.kind === "secondary"
                    ? "Supplementary law"
                    : "Tax slider"}
              </span>
            </span>
          </button>
        </th>
        <td className="align-top">
          <span className="block font-medium text-[var(--lr-ink)]">{law.currentOptionName}</span>
          <span className="mt-0.5 block text-xs text-[var(--lr-muted)]">
            {law.kind === "tax"
              ? `Baseline ${law.tax?.baselineRate ?? 0}%`
              : `Level ${law.currentOptionIndex + 1} of 5`}
          </span>
          <span
            className={`lr-status mt-1 inline-block ${
              law.changedFromBaseline ? "lr-status-warn" : "lr-status-ok"
            }`}
          >
            {law.changedFromBaseline ? "Changed" : "Baseline"}
          </span>
        </td>
        <td className="align-top">
          <div className="flex flex-wrap gap-1.5">
            {effects.slice(0, 3).map((effect) => (
              <span
                key={effect}
                className="inline-flex rounded-full border border-[var(--lr-divider)] bg-[var(--lr-surface-subtle)] px-2 py-0.5 text-[0.7rem] font-semibold text-[var(--lr-ink)]"
              >
                {effect}
              </span>
            ))}
            {effects.length > 3 ? (
              <span className="text-xs text-[var(--lr-muted)]">+{effects.length - 3} more</span>
            ) : null}
          </div>
        </td>
        <td className="align-top text-right">
          <span className="inline-flex min-w-7 justify-center rounded-full border border-[var(--lr-divider)] bg-[var(--lr-surface-subtle)] px-2 py-0.5 text-xs font-semibold tabular-nums">
            {law.history.length}
          </span>
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={4} className="bg-[var(--lr-surface-muted)] !p-0">
            <div className="grid gap-5 border-l-2 border-[var(--lr-accent)] px-5 py-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
              <div>
                <p className="text-sm leading-relaxed text-[var(--lr-ink)]">{law.description}</p>
                {law.kind === "tax" && law.tax ? (
                  <div className="mt-3">
                    <p className="text-xs font-bold uppercase tracking-wide text-[var(--lr-muted)]">
                      Rate range
                    </p>
                    <p className="mt-1 text-sm">
                      Current {law.tax.currentRate}% · Range {law.tax.minRate}% to {law.tax.maxRate}
                      % · Step {law.tax.step} points
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {law.tax.waypoints.map((waypoint) => (
                        <span
                          key={`${waypoint.rate}-${waypoint.label}`}
                          className="rounded-full border border-[var(--lr-divider)] px-2 py-0.5 text-xs text-[var(--lr-muted)]"
                        >
                          {waypoint.rate}% {waypoint.label}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="mt-3">
                    <p className="text-xs font-bold uppercase tracking-wide text-[var(--lr-muted)]">
                      Policy options
                    </p>
                    <ol className="mt-2 space-y-1.5">
                      {law.options.map((option) => (
                        <li
                          key={option.id}
                          className={`rounded border px-3 py-2 text-sm ${
                            option.isCurrent
                              ? "border-[var(--lr-accent-border)] bg-[var(--lr-accent-soft)]"
                              : "border-[var(--lr-divider)] bg-[var(--lr-surface)]"
                          }`}
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="font-semibold">
                              Level {option.index + 1}: {option.name}
                            </span>
                            <span className="text-xs text-[var(--lr-muted)]">
                              {optionCostLabel(law, option.index)}
                            </span>
                          </div>
                          {option.description ? (
                            <p className="mt-1 text-xs text-[var(--lr-muted)]">
                              {option.description}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--lr-muted)]">
                    How this law works
                  </p>
                  <ul className="mt-2 space-y-1 text-sm">
                    {law.targets.map((target) => (
                      <li
                        key={target.metricId}
                        className="flex items-baseline justify-between gap-3"
                      >
                        <span>{target.label}</span>
                        <span className="text-xs text-[var(--lr-muted)]">
                          {target.pointsPerLevel >= 0 ? "+" : ""}
                          {target.pointsPerLevel} points per level
                        </span>
                      </li>
                    ))}
                    {law.kind === "tax" ? (
                      <li className="text-[var(--lr-muted)]">
                        The rate feeds the federal budget and applies to the national tax base.
                      </li>
                    ) : (
                      <li className="text-xs text-[var(--lr-muted)]">
                        Levels shift the policy target, drift public metrics toward it, and cost or
                        raise the share of GDP shown above. Every listed option has a mechanical
                        effect.
                      </li>
                    )}
                  </ul>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--lr-muted)]">
                    Enacted record
                  </p>
                  {law.history.length === 0 ? (
                    <p className="mt-2 text-sm text-[var(--lr-muted)]">
                      {law.changedFromBaseline
                        ? "A new law is recorded in force."
                        : "This law stands at its opening baseline. No replacement has been recorded."}
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1.5 text-sm">
                      {law.history.map((entry, index) => (
                        <li
                          key={`${entry.title}-${entry.enactedAt ?? entry.enactedYear ?? index}`}
                          className="flex flex-wrap items-baseline justify-between gap-2"
                        >
                          <span>
                            {entry.billExists && entry.billId ? (
                              <Link href={`/congress/bills/${entry.billId}`} className="lr-link">
                                {entry.title}
                              </Link>
                            ) : (
                              entry.title
                            )}
                            {entry.optionName ? (
                              <span className="text-xs text-[var(--lr-muted)]">
                                {" "}
                                · {entry.optionName}
                              </span>
                            ) : null}
                          </span>
                          <span className="text-xs text-[var(--lr-muted)]">
                            {entry.enactedYear ?? "Unknown year"}
                            {entry.isActive ? " · In force" : " · Repealed"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <Link href="/assembly/legislation" className="lr-link text-sm font-semibold">
                  Open the legislative record
                </Link>
              </div>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

export function TerenaCodeClient({ data }: { data: TerenaCodeRead }) {
  const [query, setQuery] = useState("");
  const [areaId, setAreaId] = useState<string>("all");
  const [openId, setOpenId] = useState<string | null>(null);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredAreas = useMemo<TerenaCodeArea[]>(() => {
    return data.areas
      .filter((area) => areaId === "all" || area.id === areaId)
      .map((area) => ({
        ...area,
        laws: area.laws.filter((law) => {
          if (!normalizedQuery) return true;
          const haystack = [
            law.title,
            law.description,
            law.areaName,
            law.currentOptionName,
            ...law.options.map((option) => `${option.name} ${option.description}`),
          ]
            .join(" ")
            .toLowerCase();
          return haystack.includes(normalizedQuery);
        }),
      }))
      .filter((area) => area.laws.length > 0);
  }, [data.areas, areaId, normalizedQuery]);

  const shown = filteredAreas.reduce((sum, area) => sum + area.laws.length, 0);

  return (
    <div className="space-y-5">
      <section className="lr-card lr-card-pad" aria-label="Search the Terena Code">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-0 flex-1 basis-64">
            <span className="sr-only">Search the Terena Code</span>
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--lr-muted)]"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search laws, options and policy areas"
              className="lr-input w-full !pl-9"
            />
          </label>
          <p className="text-sm text-[var(--lr-muted)]" aria-live="polite">
            {shown} of {data.totalLaws} laws
          </p>
        </div>
        <div className="lr-code-area-chips mt-4" role="group" aria-label="Policy areas">
          <button
            type="button"
            onClick={() => setAreaId("all")}
            aria-pressed={areaId === "all"}
            className={`lr-btn lr-btn-sm ${areaId === "all" ? "lr-btn-primary" : ""}`}
          >
            All areas
            <span className="ml-2 rounded-full bg-black/20 px-1.5 text-xs tabular-nums">
              {data.totalLaws}
            </span>
          </button>
          {data.areas.map((area) => (
            <button
              key={area.id}
              type="button"
              onClick={() => setAreaId(area.id)}
              aria-pressed={areaId === area.id}
              className={`lr-btn lr-btn-sm ${areaId === area.id ? "lr-btn-primary" : ""}`}
            >
              {area.name}
              <span className="ml-2 rounded-full bg-black/20 px-1.5 text-xs tabular-nums">
                {area.count}
              </span>
            </button>
          ))}
        </div>
      </section>

      {filteredAreas.length === 0 ? (
        <div className="lr-empty">
          <p className="lr-empty-strong">No laws match this search.</p>
          <p className="mt-1">Try a broader term or choose all policy areas.</p>
          <button
            type="button"
            className="lr-btn lr-btn-sm mt-3"
            onClick={() => {
              setQuery("");
              setAreaId("all");
            }}
          >
            Clear search
          </button>
        </div>
      ) : (
        filteredAreas.map((area) => (
          <section key={area.id} className="lr-card" aria-labelledby={`code-area-${area.id}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--lr-divider)] px-4 py-3">
              <h2 id={`code-area-${area.id}`} className="text-base font-bold text-[var(--lr-ink)]">
                {area.name}
              </h2>
              <span className="text-xs text-[var(--lr-muted)]">
                {area.laws.length} {area.laws.length === 1 ? "law" : "laws"}
              </span>
            </div>
            <div className="lr-table-wrap !rounded-none !border-0">
              <table className="lr-table min-w-[720px]">
                <thead>
                  <tr>
                    <th scope="col">Law</th>
                    <th scope="col">Current law</th>
                    <th scope="col">Effects</th>
                    <th scope="col" className="text-right">
                      History
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {area.laws.map((law) => (
                    <LawRow
                      key={law.id}
                      law={law}
                      open={openId === law.id}
                      onToggle={() => setOpenId((current) => (current === law.id ? null : law.id))}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </div>
  );
}
