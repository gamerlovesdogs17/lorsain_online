/**
 * Central Lorsain currency presentation.
 *
 * The Republic of Terena keeps its internal accounting currency code `TRN`
 * and all stored values, units and conservation rules unchanged. Player-facing
 * presentation uses the national mark `Ŧ`:
 *   Ŧ25,000 · Ŧ50B · Ŧ3.24T
 */
export const LORSAIN_CURRENCY_SYMBOL = "Ŧ";
export const LORSAIN_CURRENCY_CODE = "TRN";

function signOf(value: number): string {
  return value < 0 ? "-" : "";
}

/** Full whole-unit presentation, e.g. `Ŧ25,000`. */
export function formatLorsain(amount: number | null | undefined, fractionDigits = 0): string {
  if (amount == null || !Number.isFinite(amount)) return "No data";
  const abs = Math.abs(amount);
  const body = abs.toLocaleString("en-US", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
  return `${signOf(amount)}${LORSAIN_CURRENCY_SYMBOL}${body}`;
}

/** Two-decimal presentation for prices and balances, e.g. `Ŧ1,250.50`. */
export function formatLorsainPrecise(amount: number): string {
  return formatLorsain(amount, 2);
}

/**
 * Compact presentation with one or two decimals where useful:
 * 25000 → Ŧ25,000, 50_000_000_000 → Ŧ50B, 3_240_000_000_000 → Ŧ3.24T.
 */
export function formatLorsainCompact(
  amount: number | null | undefined,
  fixedDecimals = false
): string {
  if (amount == null || !Number.isFinite(amount)) return "No data";
  const sign = signOf(amount);
  const abs = Math.abs(amount);
  const trim = (value: number, digits: number) =>
    fixedDecimals
      ? value.toFixed(digits)
      : value
          .toFixed(digits)
          .replace(/\.0+$/, "")
          .replace(/(\.\d*?[1-9])0+$/, "$1");
  if (abs >= 1_000_000_000_000)
    return `${sign}${LORSAIN_CURRENCY_SYMBOL}${trim(abs / 1_000_000_000_000, 2)}T`;
  if (abs >= 1_000_000_000)
    return `${sign}${LORSAIN_CURRENCY_SYMBOL}${trim(abs / 1_000_000_000, 2)}B`;
  if (abs >= 1_000_000) return `${sign}${LORSAIN_CURRENCY_SYMBOL}${trim(abs / 1_000_000, 1)}M`;
  if (abs >= 10_000)
    return `${sign}${LORSAIN_CURRENCY_SYMBOL}${Math.round(abs).toLocaleString("en-US")}`;
  return formatLorsain(amount, abs < 100 && !Number.isInteger(abs) ? 2 : 0);
}

/** Millions input (national accounts) to compact/whole display. */
export function formatLorsainMillions(millions: number | null | undefined): string {
  if (millions == null || !Number.isFinite(millions)) return "No data";
  return formatLorsainCompact(millions * 1_000_000);
}

export function formatLorsainPercent(value: number | null | undefined, digits = 1): string {
  if (value == null || !Number.isFinite(value)) return "No data";
  return `${value >= 0 ? "" : "-"}${Math.abs(value).toFixed(digits)}%`;
}

export function formatLorsainNumber(
  value: number | null | undefined,
  fractionDigits?: number
): string {
  if (value == null || !Number.isFinite(value)) return "No data";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: fractionDigits ?? 0,
    maximumFractionDigits: fractionDigits ?? 0,
  });
}

import { TERENA_LEGACY_CURRENCY_PATTERNS } from "@/lib/countries/ter/currencyDisplay";

const DOMESTIC_CURRENCY_RULES = new Map<string, ReadonlyArray<[RegExp, string]>>([
  ["ter", TERENA_LEGACY_CURRENCY_PATTERNS],
]);

/**
 * Presentation-only cleanup for stored domestic legislative text that embeds
 * an internal currency code. The stored record is never modified.
 */
export function displayDomesticCurrencyText(
  text: string | null | undefined,
  countryId?: string | null
): string {
  if (!text) return text ?? "";
  const rules = DOMESTIC_CURRENCY_RULES.get((countryId ?? "").toLowerCase());
  if (!rules) return text;
  return rules.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), text);
}
