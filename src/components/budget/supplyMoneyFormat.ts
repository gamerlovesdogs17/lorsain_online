/**
 * Shared money formatter for appropriations statements. Large values use
 * compact scale suffixes (T, B, M, K); exact formatting is kept for smaller
 * budgets and tooltips. Currencies Intl cannot resolve (such as TRN) fall back
 * to the canonical currency symbol table.
 */
import { CURRENCY_SYMBOLS, type CurrencyCode } from "@/lib/constants/currencyCodes";

export function usesCompactBudgetScale(referenceTotal: number | null | undefined): boolean {
  return (
    typeof referenceTotal === "number" &&
    Number.isFinite(referenceTotal) &&
    Math.abs(referenceTotal) >= 1_000_000
  );
}

function intlNarrowSymbol(currencyCode: string): string | null {
  try {
    const parts = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currencyCode,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(0);
    const value = parts.find((p) => p.type === "currency")?.value;
    return value && value !== currencyCode ? value : null;
  } catch {
    return null;
  }
}

function canonicalSymbol(currencyCode: string): string | null {
  return CURRENCY_SYMBOLS[currencyCode as CurrencyCode] ?? null;
}

export function currencySymbolFor(currencyCode: string): string {
  return intlNarrowSymbol(currencyCode) ?? canonicalSymbol(currencyCode) ?? "$";
}

export function formatExactCurrency(
  value: number | null | undefined,
  currencyCode: string
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "Unavailable";
  const roundedCents = Math.round(value * 100);
  const fractionDigits = roundedCents % 100 === 0 ? 0 : 2;
  const symbol = intlNarrowSymbol(currencyCode) ? null : canonicalSymbol(currencyCode);
  if (symbol) {
    const body = (Math.abs(roundedCents) / 100).toLocaleString("en-US", {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    });
    return `${roundedCents < 0 ? "-" : ""}${symbol}${body}`;
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currencyCode,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(roundedCents / 100);
}

function formatScaledMagnitude(abs: number, sym: string): string {
  if (abs >= 1_000_000_000_000) {
    const t = abs / 1_000_000_000_000;
    return `${sym}${t.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}T`;
  }
  if (abs >= 1_000_000_000) {
    const b = abs / 1_000_000_000;
    return `${sym}${b.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}B`;
  }
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sym}${m.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sym}${k.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}K`;
  }
  return `${sym}${Math.round(abs).toLocaleString("en-US")}`;
}

export function formatBudgetAmount(
  value: number | null | undefined,
  currencyCode: string,
  compactScale: boolean
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "Unavailable";
  if (!compactScale) return formatExactCurrency(value, currencyCode);
  const sym = currencySymbolFor(currencyCode);
  if (Math.abs(value) < 0.5) return `${sym}0`;
  const sign = value < 0 ? "-" : "";
  return `${sign}${formatScaledMagnitude(Math.abs(value), sym)}`;
}

export function formatSignedBudgetAmount(
  value: number | null | undefined,
  currencyCode: string,
  compactScale: boolean
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "Unavailable";
  if (!compactScale) {
    const formatted = formatExactCurrency(value, currencyCode);
    return value > 0 && !formatted.startsWith("+") ? `+${formatted}` : formatted;
  }
  const sym = currencySymbolFor(currencyCode);
  if (Math.abs(value) < 0.5) return `${sym}0`;
  const sign = value > 0 ? "+" : "-";
  return `${sign}${formatScaledMagnitude(Math.abs(value), sym)}`;
}
