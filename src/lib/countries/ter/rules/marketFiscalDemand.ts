import type { PublicBudgetLinePurchase } from "@/lib/market/producerMarket/publicBuyerRules";
import { shadowBook } from "@/lib/market/producerMarket/shadowCarryRules";
import { publicOrderId } from "@/lib/market/producerMarket/publicCarryRules";
import { TERENA_PRIMARY_APPROPRIATIONS, type TerenaSpendingPurpose } from "./fiscalAuthority";
import type { TerenaFiscalAdvanceRow } from "./fiscalAdvances";

function tolerance(amount: number) {
  return Number.EPSILON * 64 * Math.max(1, Math.abs(amount));
}

/**
 * After the advance returns, the public buyer keeps only the opening balance
 * it held before the advance (for example, a treasury procurement receipt).
 * Legacy receipts without the witness accept any nonnegative close.
 */
export function publicBuyerCloseBalanceProblem(input: {
  closingCash: number | undefined;
  openingCash: number | null;
  advanced: number;
}): string | null {
  const tol = tolerance(input.advanced);
  if (
    typeof input.closingCash !== "number" ||
    !Number.isFinite(input.closingCash) ||
    input.closingCash < -tol
  )
    return "invalid buyer cash";
  if (input.openingCash === null) return null;
  if (Math.abs(input.closingCash - input.openingCash) > Math.max(tol, tol * input.openingCash))
    return "closing cash differs from the opening balance";
  return null;
}

/** Native demand remains in anchor units until this single fiscal conversion boundary. */
export function terenaMarketAdvanceRows(input: {
  publicWalletId: string;
  funding: { fundingLocal: number; byBudgetLine: readonly PublicBudgetLinePurchase[] };
  householdTransfers: readonly { walletId: string; amount: number }[];
  localPerAnchor: number;
}): TerenaFiscalAdvanceRow[] {
  if (
    !input.publicWalletId ||
    !Number.isFinite(input.localPerAnchor) ||
    input.localPerAnchor <= 0 ||
    !Number.isFinite(input.funding.fundingLocal) ||
    input.funding.fundingLocal < 0
  )
    throw new Error("Invalid native fiscal demand context");
  const sum = input.funding.byBudgetLine.reduce((total, line) => total + line.amountLocal, 0);
  if (!Number.isFinite(sum) || Math.abs(sum - input.funding.fundingLocal) > tolerance(sum))
    throw new Error("Public demand lacks reconciled budget-purpose provenance");
  const publicRows = input.funding.byBudgetLine.flatMap((line): TerenaFiscalAdvanceRow[] => {
    if (
      !Object.hasOwn(TERENA_PRIMARY_APPROPRIATIONS, line.category) ||
      !Number.isFinite(line.amountLocal) ||
      line.amountLocal < 0
    )
      throw new Error("Public demand has an unauthorized or invalid funding purpose");
    if (line.amountLocal === 0) return [];
    return [
      {
        purpose: line.category as TerenaSpendingPurpose,
        walletId: input.publicWalletId,
        walletKind: "publicBuyer",
        amount: line.amountLocal * input.localPerAnchor,
        line: {
          commodity: line.commodity,
          book: shadowBook(line.book, line.commodity, "TER"),
          ...(line.stateId ? { stateId: line.stateId } : {}),
        },
      },
    ];
  });
  const householdRows = input.householdTransfers.flatMap((transfer): TerenaFiscalAdvanceRow[] => {
    if (!transfer.walletId || !Number.isFinite(transfer.amount) || transfer.amount < 0)
      throw new Error("Invalid native government household transfer");
    return transfer.amount === 0
      ? []
      : [
          {
            purpose: "socialSecurity",
            walletKind: "households",
            walletId: transfer.walletId,
            amount: transfer.amount * input.localPerAnchor,
          },
        ];
  });
  return [...publicRows, ...householdRows];
}

/** Shared goods split their cleared cost by their original purpose funding, not wallet-wide guesses. */
export function terenaMarketReturnRows(input: {
  advanceRows: readonly TerenaFiscalAdvanceRow[];
  outcomes: readonly {
    accountId: string;
    commodity: string;
    book: string;
    stateId?: string;
    spentAnchor?: number;
  }[];
  localPerAnchor: number;
}) {
  if (!Number.isFinite(input.localPerAnchor) || input.localPerAnchor <= 0)
    throw new Error("Invalid fiscal return valuation");
  const lines = input.advanceRows.filter((row) => row.walletKind === "publicBuyer");
  const wallets = new Set(lines.map((row) => row.walletId));
  const funding = new Map<string, number>();
  const idOf = (row: TerenaFiscalAdvanceRow) => {
    if (!row.line) throw new Error("Original public advance has no order-line provenance");
    return publicOrderId(row.walletId, row.line.commodity, row.line.book, row.line.stateId);
  };
  for (const row of lines) {
    if (!Number.isFinite(row.amount) || row.amount <= 0)
      throw new Error("Invalid original public funding amount");
    const id = idOf(row);
    funding.set(id, (funding.get(id) ?? 0) + row.amount);
  }
  const spent = new Map<string, number>();
  for (const row of input.outcomes) {
    if (!wallets.has(row.accountId)) continue;
    if (row.spentAnchor == null || !Number.isFinite(row.spentAnchor) || row.spentAnchor < 0)
      throw new Error("Fiscal return requires actual native cleared expenditure");
    const id = publicOrderId(row.accountId, row.commodity, row.book, row.stateId);
    const amount = row.spentAnchor * input.localPerAnchor;
    if (!funding.has(id) && amount > 0)
      throw new Error("Public purchase has no original funded purpose");
    spent.set(id, (spent.get(id) ?? 0) + amount);
  }
  for (const [id, amount] of spent) {
    const advanced = funding.get(id) ?? 0;
    if (!Number.isFinite(amount) || amount - advanced > tolerance(advanced))
      throw new Error("Cleared public expenditure exceeds its original advance");
  }
  return lines.flatMap((row) => {
    const id = idOf(row);
    const advanced = funding.get(id)!;
    const unusedShare = Math.max(0, 1 - (spent.get(id) ?? 0) / advanced);
    const amount = row.amount * unusedShare;
    return amount > 0 ? [{ purpose: row.purpose, walletId: row.walletId, amount }] : [];
  });
}
