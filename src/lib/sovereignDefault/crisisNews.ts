/**
 * System-news emit helpers for sovereign-default events.
 *
 * Three Phase 4 events:
 *   - auctionUndersubscribed: 0.7 <= demand < 1.0
 *   - auctionFailed: demand < 0.7 (with running count)
 *   - crisisFired: warning + 3rd consecutive failure -> crisisPending
 *
 * All emit via `createSystemNewsPost(content, "sovereign")`.
 */

import { createSystemNewsPost } from "@/lib/news";
import { COUNTRY_CONFIGS, type CountryId } from "@/lib/constants/countries";
import { CURRENCY_SYMBOLS, type CurrencyCode } from "@/lib/constants/currencyCodes";
import { formatFundsCompact } from "@/lib/utils/formattersCore";
import { FAILED_AUCTION_COUNT_FOR_CRISIS } from "./constants";

function formatDemand(demandRatio: number): string {
  return demandRatio.toFixed(2);
}

export async function emitAuctionUndersubscribedNews(
  countryCode: string,
  demandRatio: number
): Promise<void> {
  const content =
    `Bond Auction Undersubscribed in ${countryCode}: market demand ${formatDemand(demandRatio)}. ` +
    `Treasury raised funds at a yield premium; investor confidence is wavering.`;
  await createSystemNewsPost(content, "sovereign");
}

export async function emitAuctionFailedNews(
  countryCode: string,
  demandRatio: number,
  consecutiveCount: number
): Promise<void> {
  const displayCount = Math.min(consecutiveCount, FAILED_AUCTION_COUNT_FOR_CRISIS);
  const content =
    `Bond Auction Failed in ${countryCode}: demand collapsed to ${formatDemand(demandRatio)} ` +
    `(${displayCount}/${FAILED_AUCTION_COUNT_FOR_CRISIS} consecutive failed auctions). ` +
    `One more failure may force a sovereign-debt crisis.`;
  await createSystemNewsPost(content, "sovereign");
}

export async function emitCrisisFiredNews(countryCode: string, currentTurn: number): Promise<void> {
  const content =
    `Sovereign Debt Crisis in ${countryCode}: bond auctions have failed ${FAILED_AUCTION_COUNT_FOR_CRISIS} ` +
    `consecutive times. The head of state must choose a resolution path within 12 hours. ` +
    `(turn ${currentTurn})`;
  await createSystemNewsPost(content, "sovereign");
}

function formatPrincipalAbbrev(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e12) return `$${(value / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  return `$${value.toFixed(0)}`;
}

export async function emitBailoutGrantedNews(
  countryCode: string,
  currentTurn: number,
  principal: number
): Promise<void> {
  const content =
    `Sovereign Crisis Resolved in ${countryCode}: IMF bailout granted ` +
    `(${formatPrincipalAbbrev(principal)} facility). Country enters recovery; austerity in effect. ` +
    `(turn ${currentTurn})`;
  await createSystemNewsPost(content, "sovereign");
}

export async function emitRepudiatedNews(
  countryCode: string,
  currentTurn: number,
  bondsAffected: number
): Promise<void> {
  const content =
    `Sovereign Default in ${countryCode}: government has repudiated all outstanding ` +
    `sovereign debt (${bondsAffected} bond series). Bond markets locked; recovery beginning. ` +
    `(turn ${currentTurn})`;
  await createSystemNewsPost(content, "sovereign");
}

export async function emitRestructuredNews(
  countryCode: string,
  currentTurn: number,
  haircutPercent: number,
  bondsAffected: number
): Promise<void> {
  const haircutPct = Math.round(haircutPercent * 100);
  const content =
    `Sovereign Restructuring in ${countryCode}: ${haircutPct}% haircut applied to ` +
    `${bondsAffected} sovereign bond series, with extended maturities. Recovery beginning. ` +
    `(turn ${currentTurn})`;
  await createSystemNewsPost(content, "sovereign");
}

export async function emitMonetizedNews(
  countryCode: string,
  currentTurn: number,
  printedAmount: number,
  inflationShockPp: number
): Promise<void> {
  const content =
    `Sovereign Monetization in ${countryCode}: central bank printed ` +
    `${formatPrincipalAbbrev(printedAmount)} to cover the financing gap, ` +
    `adding ${inflationShockPp.toFixed(1)} percentage points to inflation. ` +
    `(turn ${currentTurn})`;
  await createSystemNewsPost(content, "sovereign");
}

export async function emitRecoveryCompleteNews(
  countryCode: string,
  currentTurn: number
): Promise<void> {
  const content =
    `Sovereign Recovery Complete in ${countryCode}: bond markets re-opened; ` +
    `credit rating reset. (turn ${currentTurn})`;
  await createSystemNewsPost(content, "sovereign");
}

export async function emitImfBoardStatementNews(
  countryCode: string,
  kind: "publicEndorsement" | "publicCriticism",
  statement: string
): Promise<void> {
  const verb = kind === "publicEndorsement" ? "endorses" : "criticizes";
  const tone =
    kind === "publicEndorsement"
      ? "Public-trust modifier applied positively across markets."
      : "Public-trust modifier applied negatively across markets.";
  const trimmed = statement.length > 280 ? statement.slice(0, 277) + "…" : statement;
  const body = trimmed.length > 0 ? ` "${trimmed}"` : "";
  const content = `IMF Board ${verb} ${countryCode}'s bailout terms.${body} ${tone}`;
  await createSystemNewsPost(content, "sovereign");
}

function countryDisplayName(countryCode: string): string {
  return COUNTRY_CONFIGS[countryCode as CountryId]?.name ?? countryCode;
}

function formatLocalAbbrev(value: number, currencyCode?: string | null): string {
  const symbol = currencyCode ? (CURRENCY_SYMBOLS[currencyCode as CurrencyCode] ?? "Ŧ") : "Ŧ";
  return formatFundsCompact(value, symbol);
}

export async function emitPaymentDefaultNews(
  countryCode: string,
  currentTurn: number,
  unpaidPrincipalLocal: number,
  unpaidInterestLocal: number,
  partialRepaymentLocal: number,
  currencyCode?: string | null,
  severity: "default" | "arrears" = "default"
): Promise<void> {
  const parts = [
    ...(unpaidPrincipalLocal > 0
      ? [`unpaid principal ${formatLocalAbbrev(unpaidPrincipalLocal, currencyCode)}`]
      : []),
    ...(unpaidInterestLocal > 0
      ? [`unpaid interest ${formatLocalAbbrev(unpaidInterestLocal, currencyCode)}`]
      : []),
    ...(partialRepaymentLocal > 0
      ? [
          `partial repayment already held in escrow ${formatLocalAbbrev(partialRepaymentLocal, currencyCode)}`,
        ]
      : []),
  ];
  const headline =
    severity === "default" ? "Sovereign Payment Default" : "Sovereign Payment Arrears";
  const content =
    `${headline} in ${countryDisplayName(countryCode)}: due obligations remain unpaid ` +
    `(${parts.join(", ")}). The liabilities stay on the sovereign ledger; ` +
    `the executive and Assembly must choose a lawful resolution. (turn ${currentTurn})`;
  await createSystemNewsPost(content, "sovereign");
}

export async function emitPaymentDefaultCuredNews(
  countryCode: string,
  currentTurn: number
): Promise<void> {
  const content =
    `Sovereign Payment Default Cured in ${countryDisplayName(countryCode)}: the overdue obligations were paid in full. ` +
    `(turn ${currentTurn})`;
  await createSystemNewsPost(content, "sovereign");
}

export async function emitInterestSpiralCrisisNews(
  countryCode: string,
  currentTurn: number,
  spiralYears: number
): Promise<void> {
  const content =
    `Sovereign Debt Crisis: ${countryCode}: debt interest has taken more than half of ` +
    `government revenue for ${spiralYears} fiscal years in a row. The government is ` +
    `restructuring its sovereign debt. (turn ${currentTurn})`;
  await createSystemNewsPost(content, "sovereign");
}
