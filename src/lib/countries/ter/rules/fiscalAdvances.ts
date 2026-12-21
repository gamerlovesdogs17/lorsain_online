import type { BankingTransition } from "@/lib/banking/rules/boundary";
import type { ProducerEconomyAccount } from "@/lib/db/types/producerEconomy";
import {
  TERENA_PRIMARY_APPROPRIATIONS,
  terenaFiscalPayment,
  terenaCashLawProblem,
  type TerenaCashLaw,
  type TerenaSpendingPurpose,
} from "./fiscalAuthority";

export interface TerenaFiscalAdvanceRow {
  purpose: TerenaSpendingPurpose;
  walletId: string;
  walletKind: Extract<ProducerEconomyAccount["kind"], "publicBuyer" | "households">;
  amount: number;
  line?: { commodity: string; book: string; stateId?: string };
}

export interface TerenaFiscalAdvanceContext {
  worldEpoch: string;
  turn: number;
  law: TerenaCashLaw | undefined;
  supplyRevision: number;
  treasuryCash: number;
  spentInPeriod: Partial<Record<TerenaSpendingPurpose, number>>;
  spentInTurn: Partial<Record<TerenaSpendingPurpose, number>>;
  localPerAnchor: number;
}

export interface TerenaFiscalAdvanceReceipt {
  worldEpoch: string;
  key: string;
  turn: number;
  billId: string;
  periodStart: number;
  rows: readonly TerenaFiscalAdvanceRow[];
}

/** Returns release the original authorization even after that authority expires. */
export function terenaFiscalAdvanceReturn(
  input: Omit<TerenaFiscalAdvanceContext, "law"> & {
    advance: TerenaFiscalAdvanceReceipt;
    rows: readonly Pick<TerenaFiscalAdvanceRow, "purpose" | "walletId" | "amount">[];
    walletCash?: Readonly<Record<string, number>>;
  }
): BankingTransition {
  const original = input.advance;
  if (
    !input.worldEpoch ||
    !Number.isSafeInteger(input.turn) ||
    !Number.isSafeInteger(original.turn) ||
    original.turn < 1 ||
    original.worldEpoch !== input.worldEpoch ||
    input.turn < original.turn ||
    !Number.isSafeInteger(original.periodStart) ||
    original.periodStart < 1 ||
    original.key !== `terena-market-advance:${input.worldEpoch}:${original.turn}` ||
    !/^[a-f\d]{24}$/.test(original.billId) ||
    !Number.isSafeInteger(input.supplyRevision) ||
    input.supplyRevision < 0 ||
    !Number.isFinite(input.treasuryCash) ||
    input.treasuryCash < 0 ||
    !Number.isFinite(input.localPerAnchor) ||
    input.localPerAnchor <= 0
  )
    throw new Error("Invalid original fiscal advance identity");
  const normalized = input.rows.map((row) => ({ ...row }));
  if (input.walletCash) {
    const totals = new Map<string, number>();
    for (const row of normalized)
      totals.set(row.walletId, (totals.get(row.walletId) ?? 0) + row.amount);
    for (const [walletId, total] of totals) {
      const available = input.walletCash[walletId];
      if (available === undefined) continue;
      if (!Number.isFinite(available) || available < 0)
        throw new Error("Invalid available public wallet cash");
      const tolerance = Number.EPSILON * 64 * Math.max(1, total);
      if (total > available + tolerance)
        throw new Error("Return exceeds available public wallet cash");
      if (total <= available) continue;
      let remaining = total - available + Number.EPSILON * 16 * Math.max(1, total);
      for (let index = normalized.length - 1; index >= 0 && remaining > 0; index--) {
        const row = normalized[index];
        if (row.walletId !== walletId) continue;
        const cut = Math.min(row.amount, remaining);
        row.amount -= cut;
        remaining -= cut;
      }
    }
  }
  const rows = normalized.filter((row) => row.amount > 0);
  const byPurpose = new Map<TerenaSpendingPurpose, number>();
  const byWallet = new Map<string, number>();
  const bySource = new Map<string, number>();
  for (const row of rows) {
    if (!Number.isFinite(row.amount) || row.amount <= 0)
      throw new Error("Invalid fiscal return amount");
    const sourceKey = JSON.stringify([row.purpose, row.walletId]);
    const returned = (bySource.get(sourceKey) ?? 0) + row.amount;
    const advanced = original.rows
      .filter(
        (source) =>
          source.purpose === row.purpose &&
          source.walletId === row.walletId &&
          source.walletKind === "publicBuyer"
      )
      .reduce((sum, source) => sum + source.amount, 0);
    if (!Number.isFinite(advanced) || returned > advanced)
      throw new Error("Return exceeds its original public advance");
    bySource.set(sourceKey, returned);
    byPurpose.set(row.purpose, (byPurpose.get(row.purpose) ?? 0) + row.amount);
    byWallet.set(row.walletId, (byWallet.get(row.walletId) ?? 0) + row.amount);
  }
  if (!byWallet.size)
    return {
      key: `terena-market-return:${input.worldEpoch}:${original.turn}`,
      kind: "terena_market_return",
      turn: input.turn,
      currency: "TRN",
      event: {
        kind: "monetary.executed",
        command: "terena.marketReturn",
        subjectType: "country",
        subjectId: "TER",
        amount: 0,
        meta: {
          billId: original.billId,
          advanceKey: original.key,
          periodStart: original.periodStart,
          rowsJson: "[]",
        },
      },
      legs: [],
      projections: [],
    };
  const filter: Record<string, unknown> = {
    _id: "TER",
    countryId: "TER",
    treasuryCashLocal: input.treasuryCash,
    "legislativeSupply.revision": input.supplyRevision,
  };
  const inc: Record<string, number> = { "legislativeSupply.revision": 1 };
  for (const [purpose, amount] of byPurpose) {
    const period = input.spentInPeriod[purpose] ?? 0;
    const turn = input.spentInTurn[purpose] ?? 0;
    if (![period, turn].every(Number.isFinite) || amount > period || amount > turn)
      throw new Error("Returned authority exceeds recorded consumption");
    for (const [path, value] of [
      [`legislativeSupply.cashSpentByPeriod.${original.periodStart}.${purpose}`, period],
      [`legislativeSupply.cashSpentByTurn.${original.turn}.${purpose}`, turn],
    ] as const) {
      filter[path] = value;
      inc[path] = -amount;
    }
  }
  const amount = [...byPurpose.values()].reduce((sum, value) => sum + value, 0);
  if (!Number.isFinite(amount)) throw new Error("Invalid aggregate fiscal return");
  const valuation = { currencyCode: "TRN", localPerAnchor: input.localPerAnchor };
  return {
    key: `terena-market-return:${input.worldEpoch}:${original.turn}`,
    kind: "terena_market_return",
    turn: input.turn,
    currency: "TRN",
    event: {
      kind: "monetary.executed",
      command: "terena.marketReturn",
      subjectType: "country",
      subjectId: "TER",
      amount,
      meta: {
        billId: original.billId,
        advanceKey: original.key,
        periodStart: original.periodStart,
        rowsJson: JSON.stringify(rows),
      },
    },
    legs: [
      ...[...byWallet].map(([walletId, returned]) => ({
        kind: "debit" as const,
        collection: "producerEconomyAccounts",
        filter: {
          _id: walletId,
          worldEpoch: input.worldEpoch,
          countryId: "TER",
          currency: "TRN",
          kind: "publicBuyer",
        },
        path: "cash",
        amount: returned,
        valuation,
        note: "Return unused original public procurement advance",
      })),
      {
        kind: "credit",
        collection: "federalBudget",
        filter,
        path: "treasuryCashLocal",
        amount,
        valuation,
        inc,
        note: "Restore original Treasury cash and consumed purpose authority",
      },
    ],
    projections: [],
  };
}

export type TerenaFiscalAdvanceOutcome =
  | { status: "funded"; transition: BankingTransition }
  | {
      status: "unfunded";
      amount: number;
      treasuryCash: number;
      shortfall: number;
      byPurpose: Partial<Record<TerenaSpendingPurpose, number>>;
    };

/** Separates a lawful appropriation from an adverse cash shortfall before any buyer is paid. */
export function terenaFiscalAdvanceOutcome(
  input: TerenaFiscalAdvanceContext & { rows: readonly TerenaFiscalAdvanceRow[] }
): TerenaFiscalAdvanceOutcome {
  const problem = terenaCashLawProblem(input.law, input.turn);
  if (problem) throw new Error(problem);
  if (
    !input.worldEpoch ||
    !Number.isSafeInteger(input.supplyRevision) ||
    input.supplyRevision < 0 ||
    !Number.isFinite(input.treasuryCash) ||
    input.treasuryCash < 0 ||
    !Number.isFinite(input.localPerAnchor) ||
    input.localPerAnchor <= 0
  )
    throw new Error("Invalid fiscal advance context");
  if (!input.rows.length)
    return {
      status: "funded",
      transition: {
        key: `terena-market-advance:${input.worldEpoch}:${input.turn}`,
        kind: "terena_market_advance",
        turn: input.turn,
        currency: "TRN",
        event: {
          kind: "monetary.executed",
          command: "terena.marketAdvance",
          subjectType: "country",
          subjectId: "TER",
          amount: 0,
          meta: { billId: input.law!.billId, periodStart: input.law!.periodStart, rowsJson: "[]" },
        },
        legs: [],
        projections: [],
      },
    };
  const byPurpose = new Map<TerenaSpendingPurpose, number>();
  const wallets = new Map<string, { kind: TerenaFiscalAdvanceRow["walletKind"]; amount: number }>();
  for (const row of input.rows) {
    if (
      !Object.hasOwn(TERENA_PRIMARY_APPROPRIATIONS, row.purpose) ||
      !row.walletId ||
      !["publicBuyer", "households"].includes(row.walletKind) ||
      !Number.isFinite(row.amount) ||
      row.amount <= 0
    )
      throw new Error("Invalid fiscal advance recipient or amount");
    const existing = wallets.get(row.walletId);
    if (existing && existing.kind !== row.walletKind)
      throw new Error("Fiscal advance wallet identity conflict");
    byPurpose.set(row.purpose, (byPurpose.get(row.purpose) ?? 0) + row.amount);
    wallets.set(row.walletId, {
      kind: row.walletKind,
      amount: (existing?.amount ?? 0) + row.amount,
    });
  }
  if (!byPurpose.size) throw new Error("A fiscal advance requires actual recipients");
  const total = [...byPurpose.values()].reduce((sum, value) => sum + value, 0);
  if (!Number.isFinite(total)) throw new Error("Invalid aggregate fiscal advance");
  const pay = (purpose: TerenaSpendingPurpose, amount: number, treasuryCash: number) =>
    terenaFiscalPayment({
      ...input,
      purpose,
      amount,
      treasuryCash,
      operationId: `market-advance:${input.turn}`,
      positionId: TERENA_PRIMARY_APPROPRIATIONS[purpose].ministries[0],
      spentInPeriod: input.spentInPeriod[purpose] ?? 0,
      spentInTurn: input.spentInTurn[purpose] ?? 0,
      essential: true,
      newProject: false,
      recipient: { kind: "publicBuyer", accountId: input.rows[0].walletId },
    });
  // Enacted authority must hold before a cash gap can count as distress.
  for (const [purpose, amount] of byPurpose) {
    const check = pay(purpose, amount, amount);
    if (!check.ok) throw new Error(check.reason);
  }
  if (total > input.treasuryCash)
    return {
      status: "unfunded",
      amount: total,
      treasuryCash: input.treasuryCash,
      shortfall: total - input.treasuryCash,
      byPurpose: Object.fromEntries(byPurpose) as Partial<Record<TerenaSpendingPurpose, number>>,
    };
  const plans = [...byPurpose].map(([purpose, amount]) => {
    const result = pay(purpose, amount, input.treasuryCash);
    if (!result.ok) throw new Error(result.reason);
    return result.transition;
  });
  const template = plans[0];
  const debit = template.legs[0];
  const filter = Object.assign({}, ...plans.map((plan) => plan.legs[0].filter));
  const inc = Object.assign({}, ...plans.map((plan) => plan.legs[0].inc));
  return {
    status: "funded",
    transition: {
      ...template,
      key: `terena-market-advance:${input.worldEpoch}:${input.turn}`,
      kind: "terena_market_advance",
      event: {
        ...template.event,
        command: "terena.marketAdvance",
        amount: total,
        meta: {
          billId: input.law!.billId,
          periodStart: input.law!.periodStart,
          rowsJson: JSON.stringify(input.rows),
        },
      },
      legs: [
        { ...debit, filter, inc, amount: total },
        ...[...wallets].map(([walletId, wallet]) => ({
          kind: "credit" as const,
          collection: "producerEconomyAccounts",
          filter: {
            _id: walletId,
            worldEpoch: input.worldEpoch,
            countryId: "TER",
            currency: "TRN",
            kind: wallet.kind,
          },
          path: "cash",
          amount: wallet.amount,
          valuation: { currencyCode: "TRN", localPerAnchor: input.localPerAnchor },
          note: "Treasury-funded native procurement or household transfer",
        })),
      ],
    },
  };
}

/** One Treasury debit fences all shared purposes before any buyer receives cash. */
export function terenaFiscalAdvance(
  input: TerenaFiscalAdvanceContext & { rows: readonly TerenaFiscalAdvanceRow[] }
): BankingTransition {
  const outcome = terenaFiscalAdvanceOutcome(input);
  if (outcome.status === "unfunded")
    throw new Error("Insufficient funded treasury cash for combined advances");
  return outcome.transition;
}
