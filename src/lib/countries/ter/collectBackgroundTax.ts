import { ObjectId, type Db, type Document } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { settleTransition } from "@/lib/banking/settlementJournal";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { centralBanksCollection } from "@/lib/db/repositories/centralBanks";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { exchangeRatesCollection } from "@/lib/db/repositories/exchangeRates";
import { billsCollection } from "@/lib/db/repositories/bills";
import { activeSupplyGrant } from "@/lib/appropriations/rules";
import { terenaBackgroundTax } from "./rules/fiscalAuthority";
import { withTerenaFiscalLedger } from "./fiscalLedger";
import { assertTerenaDevelopmentFiscalTarget } from "./developmentFiscalTarget";
import type { GameState } from "@/lib/db/types/gameState";

/** No opening envelope or future bill activates aggregate cash collection. */
export async function processTerenaFiscalReceipts(db: Db, turn: number, state: GameState) {
  if (state.preset !== "2028-default" || state.developmentInitialization?.version !== 1)
    return null;
  const budget = await federalBudgetCollection(db).findOne(
    { _id: "TER", countryId: "TER" },
    { projection: { "legislativeSupply.terenaCashLaws": 1 } }
  );
  if (!budget?.legislativeSupply?.terenaCashLaws?.some((law) => law.effectiveTurn <= turn))
    return null;
  return collectTerenaBackgroundTax(db, turn);
}

/** Collect only actual unmodeled tax resources; the signed fiscal position is not a payer. */
export async function collectTerenaBackgroundTax(db: Db, turn: number) {
  assertTerenaDevelopmentFiscalTarget(db);
  return withSessionDb(db, async (tx) => {
    const state = await gameStateCollection(tx).findOne(
      { _id: "current" },
      { projection: { preset: 1, worldEpochId: 1, currentTurn: 1, processingTargetTurn: 1 } }
    );
    if (state?.preset !== "2028-default" || !state.worldEpochId)
      throw new Error("Native Terena world required");
    const journal = bankMoneyMovesCollection<Document & { _id: string }>(tx);
    const prior = await journal.findOne(
      { _id: `terena-background-tax:${state.worldEpochId}:${turn}` },
      { projection: { status: 1, event: 1 } }
    );
    if (prior) {
      if (prior.status !== "applied") throw new Error("Unfinished background tax receipt");
      return { status: "replayed" as const, amount: prior.event?.amount as number };
    }
    if (turn !== state.currentTurn && turn !== state.processingTargetTurn)
      throw new Error("Tax collection cannot advance the native clock");
    const [budget, bank, quote, corporate] = await Promise.all([
      federalBudgetCollection(tx).findOne(
        { _id: "TER", countryId: "TER" },
        { projection: { revenue: 1, treasuryCashLocal: 1, legislativeSupply: 1 } }
      ),
      centralBanksCollection(tx).findOne(
        { _id: "TER", countryId: "TER" },
        { projection: { externalBroadMoney: 1 } }
      ),
      exchangeRatesCollection(tx).findOne(
        { _id: "TER", currencyCode: "TRN" },
        { projection: { rate: 1 } }
      ),
      journal
        .aggregate<{ amountAnchor: number }>([
          { $match: { kind: "corporate_tax_priority", status: "applied", turn } },
          {
            $group: {
              _id: null,
              amountAnchor: {
                $sum: {
                  $add: [
                    { $ifNull: ["$result.currentPaid.TER", 0] },
                    { $ifNull: ["$result.priorTaxPaid.TER", 0] },
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
    ]);
    if (!budget || !bank || !quote) throw new Error("Native fiscal counterparties unavailable");
    const grant = activeSupplyGrant(budget.legislativeSupply, turn);
    const law = budget.legislativeSupply?.terenaCashLaws?.find(
      (row) => row.billId === grant?.billId
    );
    if (
      !law ||
      !(await billsCollection(tx).findOne(
        {
          _id: new ObjectId(law.billId),
          countryId: "TER",
          status: { $in: ["signed", "veto_override"] },
          "supplyPlan.terenaCashPolicy": law.policy,
        },
        { projection: { _id: 1 } }
      ))
    )
      throw new Error("Actual enacted fiscal law required for background receipts");
    const transition = terenaBackgroundTax({
      worldEpoch: state.worldEpochId,
      turn,
      law,
      supplyRevision: budget.legislativeSupply!.revision,
      annualRevenue: budget.revenue.total,
      corporateReceiptsLocal: (corporate[0]?.amountAnchor ?? 0) * quote.rate,
      backgroundCash: bank.externalBroadMoney ?? 0,
      treasuryCash: budget.treasuryCashLocal ?? 0,
      localPerAnchor: quote.rate,
    });
    const clock = await gameStateCollection(tx).updateOne(
      {
        _id: "current",
        preset: "2028-default",
        currentTurn: state.currentTurn,
        worldEpochId: state.worldEpochId,
      },
      { $inc: { annualBudgetRevision: 1 } }
    );
    if (clock.matchedCount !== 1) throw new Error("Fiscal clock changed concurrently");
    const result = await settleTransition(
      tx,
      transition.legs.length ? withTerenaFiscalLedger(transition, "gov_tax_revenue") : transition
    );
    if (result.status !== "applied" && result.status !== "replayed")
      throw new Error(`Tax settlement rolled back: ${result.error ?? result.status}`);
    return { status: result.status, amount: transition.event.amount! };
  });
}
