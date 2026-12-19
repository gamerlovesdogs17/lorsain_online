import { createHash } from "node:crypto";
import { z } from "zod";
import type { Db, Document } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { settleTransition } from "@/lib/banking/settlementJournal";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { producerEconomyAccountsCollection } from "@/lib/db/repositories/producerEconomyAccounts";
import { assertTerenaDevelopmentFiscalTarget } from "./developmentFiscalTarget";
import { TERENA_PRIMARY_APPROPRIATIONS, type TerenaSpendingPurpose } from "./rules/fiscalAuthority";
import { terenaFiscalAdvanceReturn, type TerenaFiscalAdvanceRow } from "./rules/fiscalAdvances";
import { withTerenaFiscalLedger } from "./fiscalLedger";

export const terenaAdvanceRowsSchema = z.array(
  z.object({
    purpose: z.custom<TerenaSpendingPurpose>(
      (value) => typeof value === "string" && Object.hasOwn(TERENA_PRIMARY_APPROPRIATIONS, value)
    ),
    walletId: z.string().min(1),
    walletKind: z.enum(["publicBuyer", "households"]),
    amount: z.number().positive(),
    line: z
      .object({
        commodity: z.string().min(1),
        book: z.string().min(1),
        stateId: z.string().optional(),
      })
      .optional(),
  })
);
export const terenaReturnRowsSchema = z.array(
  terenaAdvanceRowsSchema.element.pick({ purpose: true, walletId: true, amount: true })
);

/** Closing restores the receipt's original authority rather than a reconstructed current budget. */
export async function returnTerenaMarketAdvance(
  db: Db,
  input: {
    worldEpoch: string;
    turn: number;
    advanceTurn?: number;
    localPerAnchor: number;
    rows: readonly Pick<TerenaFiscalAdvanceRow, "purpose" | "walletId" | "amount">[];
  }
) {
  assertTerenaDevelopmentFiscalTarget(db);
  return withSessionDb(db, async (tx) => {
    const journal = bankMoneyMovesCollection<Document & { _id: string }>(tx);
    const advanceTurn = input.advanceTurn ?? input.turn;
    const advanceKey = `terena-market-advance:${input.worldEpoch}:${advanceTurn}`;
    const returnKey = `terena-market-return:${input.worldEpoch}:${advanceTurn}`;
    const walletIds = [...new Set(input.rows.map((row) => row.walletId))];
    const [state, budget, advance, previous, wallets] = await Promise.all([
      gameStateCollection(tx).findOne(
        { _id: "current" },
        {
          projection: {
            preset: 1,
            worldEpochId: 1,
            currentTurn: 1,
            processingTargetTurn: 1,
          },
        }
      ),
      federalBudgetCollection(tx).findOne(
        { _id: "TER", countryId: "TER" },
        {
          projection: { legislativeSupply: 1, treasuryCashLocal: 1 },
        }
      ),
      journal.findOne({ _id: advanceKey }, { projection: { event: 1, status: 1, kind: 1 } }),
      journal.findOne({ _id: returnKey }, { projection: { event: 1, status: 1 } }),
      walletIds.length
        ? producerEconomyAccountsCollection(tx)
            .find({ _id: { $in: walletIds } }, { projection: { _id: 1, cash: 1 } })
            .toArray()
        : [],
    ]);
    if (state?.preset !== "2028-default" || state.worldEpochId !== input.worldEpoch || !budget)
      throw new Error("Fiscal return requires its original native world");
    if (!advance) return { funded: false as const, status: "opening" as const };
    const rows = [...input.rows].sort((a, b) =>
      JSON.stringify([a.purpose, a.walletId, a.amount]).localeCompare(
        JSON.stringify([b.purpose, b.walletId, b.amount])
      )
    );
    const intent = createHash("sha256")
      .update(JSON.stringify([advanceKey, input.localPerAnchor, rows]))
      .digest("hex");
    if (previous) {
      if (previous.status !== "applied" || previous.event?.meta?.intent !== intent)
        throw new Error("Fiscal return replay differs from its original settlement");
      return { funded: true as const, status: "replayed" as const };
    }
    if (
      advance.status !== "applied" ||
      advance.kind !== "terena_market_advance" ||
      typeof advance.event?.meta?.rowsJson !== "string" ||
      typeof advance.event.meta.billId !== "string" ||
      typeof advance.event.meta.periodStart !== "number"
    )
      throw new Error("An actual complete native advance receipt is required");
    if (input.turn !== state.currentTurn && input.turn !== state.processingTargetTurn)
      throw new Error("A new fiscal return cannot change the native clock");
    const periodStart = advance.event.meta.periodStart;
    const supply = budget.legislativeSupply;
    const plan = terenaFiscalAdvanceReturn({
      ...input,
      advance: {
        key: advanceKey,
        worldEpoch: input.worldEpoch,
        turn: advanceTurn,
        periodStart,
        billId: advance.event.meta.billId,
        rows: terenaAdvanceRowsSchema.parse(JSON.parse(advance.event.meta.rowsJson)),
      },
      supplyRevision: supply?.revision ?? 0,
      treasuryCash: budget.treasuryCashLocal ?? 0,
      spentInPeriod: supply?.cashSpentByPeriod?.[periodStart] ?? {},
      spentInTurn: supply?.cashSpentByTurn?.[advanceTurn] ?? {},
      walletCash: Object.fromEntries(
        wallets.map((wallet) => [String(wallet._id), wallet.cash ?? Number.NaN])
      ),
    });
    const clock = await gameStateCollection(tx).updateOne(
      {
        _id: "current",
        preset: "2028-default",
        worldEpochId: input.worldEpoch,
        currentTurn: state.currentTurn,
      },
      { $inc: { annualBudgetRevision: 1 } }
    );
    if (clock.matchedCount !== 1) throw new Error("Fiscal clock changed concurrently");
    plan.event.meta = { ...plan.event.meta, intent };
    const result = await settleTransition(
      tx,
      plan.legs.length ? withTerenaFiscalLedger(plan, "gov_budget_transfer") : plan
    );
    if (result.status !== "applied" && result.status !== "replayed")
      throw new Error(`Fiscal return rolled back: ${result.error ?? result.status}`);
    return { funded: true as const, status: result.status };
  });
}
