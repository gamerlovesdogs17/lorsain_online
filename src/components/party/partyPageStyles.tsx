import type { ReactNode } from "react";

/**
 * Shared Lorsain type and identity styles for the parties list and the party
 * hub. Headings use the Lorsain serif face and surfaces inherit the
 * navy/steel/gold tokens from src/app/lorsain.css.
 */

/** Page title. */
export const PARTY_PAGE_TITLE_CLASS = "lr-title break-words text-[#f4f7fb]";

/** Main section heading. */
export const PARTY_SECTION_HEADING_CLASS = "lr-section-title";

/** Heading for a block inside a section. */
export const PARTY_SUBHEADING_CLASS =
  "lr-serif text-body-lg font-semibold tracking-tight text-foreground";

/** Small muted label that names a value. */
export const PARTY_LABEL_CLASS = "lr-label";

/** Primary figure: Lorsain serif statistic. */
export const PARTY_VALUE_CLASS = "lr-stat-value";

/** Secondary figure, one step down from the primary one. */
export const PARTY_SMALL_VALUE_CLASS =
  "lr-serif text-body-lg font-semibold tabular-nums text-foreground";

/** Quiet text link, for navigation inside a section. */
export const PARTY_LINK_CLASS = "lr-link font-medium";

/** Underline tab with a brass rule on the active Lorsain section. */
export function partyTabClass(active: boolean): string {
  return `shrink-0 whitespace-nowrap border-b-2 py-3 text-body font-semibold tracking-wide transition-colors ${
    active
      ? "border-[#c9a227] text-[#f1e4bd]"
      : "border-transparent text-[#aab7c9] hover:text-white"
  }`;
}

/** A row of labelled figures under a page header, wrapping on narrow screens. */
export function PartyStatsRow({
  children,
  className = "px-4 sm:px-8",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <dl
      className={`flex flex-wrap gap-x-10 gap-y-4 border-t border-[#24364c] bg-[#0b1524]/55 py-4 ${className}`}
    >
      {children}
    </dl>
  );
}

/** One figure in a PartyStatsRow: a small muted label above the value. */
export function PartyStat({
  label,
  detail,
  children,
}: {
  label: ReactNode;
  /** Optional muted line under the value. */
  detail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className={PARTY_LABEL_CLASS}>{label}</dt>
      <dd className="mt-1">{children}</dd>
      {detail ? <dd className="mt-0.5 text-body-sm text-[#aab7c9]">{detail}</dd> : null}
    </div>
  );
}

/**
 * The one place a party's color appears: a small square beside its name.
 * Decorative, because the name next to it carries the meaning.
 */
export function PartySwatch({ color, className = "" }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-[2px] ${className}`.trim()}
      style={{ backgroundColor: color }}
    />
  );
}

const REGIME_STATUS_LABELS = {
  ruling: "Ruling",
  approved: "Approved",
  banned: "Banned",
} as const;

/** Regime status in a one-party state as plain words, or null elsewhere. */
export function regimeStatusLabel(
  status: keyof typeof REGIME_STATUS_LABELS | null | undefined
): string | null {
  return status ? REGIME_STATUS_LABELS[status] : null;
}
