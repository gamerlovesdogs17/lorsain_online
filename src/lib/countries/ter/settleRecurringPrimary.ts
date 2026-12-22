import type { Db, Document } from "mongodb";
import type { GameState } from "@/lib/db/types/gameState";
import { withSessionDb } from "@/lib/db/sessionDb";
import { settleTransition } from "@/lib/banking/settlementJournal";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { exchangeRatesCollection } from "@/lib/db/repositories/exchangeRates";
import { activeSupplyGrant } from "@/lib/appropriations/rules";
import { assertTerenaDevelopmentFiscalTarget } from "./developmentFiscalTarget";
import { fenceTerenaFiscalMinistries } from "./fiscalMinistryAuthority";
import { withTerenaFiscalLedger } from "./fiscalLedger";
import { terenaAuthorizedCategories } from "./rules/authorizedCategories";
import { terenaRecurringPrimary, terenaRecurringPrimaryOutcome } from "./rules/recurringPrimary";
import { terenaUnpaidObligation, terenaUnpaidPrimaryTransition } from "./rules/fiscalDistress";
import { TERENA_PRIMARY_APPROPRIATIONS, type TerenaSpendingPurpose } from "./rules/fiscalAuthority";
import { terenaAdvanceRowsSchema, terenaReturnRowsSchema } from "./returnMarketFiscalAdvance";

/** The remainder settles only after native procurement has returned unused cash and authority. */
export async function processTerenaRecurringPrimary(db: Db, turn: number, state: GameState) {
  if (state.preset !== "2028-default" || state.developmentInitialization?.version !== 1)
    return null;
  const source = await federalBudgetCollection(db).findOne(
    { _id: "TER", countryId: "TER" },
    { projection: { "legislativeSupply.terenaCashLaws": 1 } }
  );
  if (!source?.legislativeSupply?.terenaCashLaws?.some((law) => law.effectiveTurn <= turn))
    return null;
  assertTerenaDevelopmentFiscalTarget(db);
  return withSessionDb(db, async (tx) => {
    const [clock, budget, quote] = await Promise.all([
      gameStateCollection(tx).findOne(
        { _id: "current" },
        { projection: { preset: 1, worldEpochId: 1, currentTurn: 1, processingTargetTurn: 1 } }
      ),
      federalBudgetCollection(tx).findOne(
        { _id: "TER", countryId: "TER" },
        { projection: { spending: 1, treasuryCashLocal: 1, legislativeSupply: 1 } }
      ),
      exchangeRatesCollection(tx).findOne(
        { _id: "TER", currencyCode: "TRN" },
        { projection: { rate: 1 } }
      ),
    ]);
    if (clock?.preset !== "2028-default" || !clock.worldEpochId || !budget || !quote)
      throw new Error("Native recurring fiscal counterparties unavailable");
    const epoch = clock.worldEpochId;
    const journal = bankMoneyMovesCollection<Document & { _id: string }>(tx);
    const receipts = await journal
      .find(
        {
          _id: {
            $in: [
              `terena-market-advance:${epoch}:${turn}`,
              `terena-market-return:${epoch}:${turn}`,
              `terena-recurring-primary:${epoch}:${turn}`,
            ],
          },
        },
        { projection: { status: 1, event: 1 } }
      )
      .toArray();
    const prior = receipts.find((row) => row._id === `terena-recurring-primary:${epoch}:${turn}`);
    if (prior) {
      if (prior.status !== "applied") throw new Error("Unfinished recurring primary settlement");
      return { status: "replayed" as const, amount: prior.event?.amount as number };
    }
    if (receipts.length !== 2 || receipts.some((row) => row.status !== "applied"))
      throw new Error("Recurring primary settlement requires completed market advance and return");
    if (turn !== clock.currentTurn && turn !== clock.processingTargetTurn)
      throw new Error("Primary settlement cannot advance the native clock");
    const supply = budget.legislativeSupply;
    const grant = activeSupplyGrant(supply, turn);
    const law = supply?.terenaCashLaws?.find((row) => row.billId === grant?.billId);
    if (!law) throw new Error("Current enacted cash authority required for primary expenditure");
    if (receipts.some((row) => row.event?.meta?.billId !== law.billId))
      throw new Error("Fiscal authority changed during market settlement");
    const authorized = terenaAuthorizedCategories(budget.spending.byCategory, law, turn);
    const returnedReceipt = receipts.find(
      (row) => row._id === `terena-market-return:${epoch}:${turn}`
    )!;
    if (typeof returnedReceipt.event?.meta?.rowsJson !== "string")
      throw new Error("Original native market return provenance is required");
    const returnedInTurn: Partial<Record<TerenaSpendingPurpose, number>> = {};
    for (const row of terenaReturnRowsSchema.parse(JSON.parse(returnedReceipt.event.meta.rowsJson)))
      returnedInTurn[row.purpose] = (returnedInTurn[row.purpose] ?? 0) + row.amount;
    const advanceReceipt = receipts.find(
      (row) => row._id === `terena-market-advance:${epoch}:${turn}`
    )!;
    const refusedInTurn: Partial<Record<TerenaSpendingPurpose, number>> = {};
    if (advanceReceipt.event?.meta?.unfunded === true) {
      if (typeof advanceReceipt.event?.meta?.rowsJson !== "string")
        throw new Error("Refused native market advance rows are required");
      for (const row of terenaAdvanceRowsSchema.parse(
        JSON.parse(advanceReceipt.event.meta.rowsJson)
      ))
        refusedInTurn[row.purpose] = (refusedInTurn[row.purpose] ?? 0) + row.amount;
    }
    const fundingInput = {
      worldEpoch: epoch,
      turn,
      law,
      supplyRevision: supply!.revision,
      treasuryCash: budget.treasuryCashLocal ?? 0,
      spentInPeriod: supply?.cashSpentByPeriod?.[law.periodStart] ?? {},
      spentInTurn: supply?.cashSpentByTurn?.[turn] ?? {},
      localPerAnchor: quote.rate,
      annualByPurpose: authorized.categories,
      returnedInTurn,
      refusedInTurn,
      primaryAnnual:
        budget.spending.total - budget.spending.debtInterest - authorized.reductionAnnual,
    };
    const outcome = terenaRecurringPrimaryOutcome(fundingInput);
    if (outcome.status === "unfunded") {
      const purposes: Partial<Record<TerenaSpendingPurpose, number>> = {};
      for (const row of outcome.rows) {
        if (row.background > 0 && row.purpose in TERENA_PRIMARY_APPROPRIATIONS)
          purposes[row.purpose as TerenaSpendingPurpose] =
            (purposes[row.purpose as TerenaSpendingPurpose] ?? 0) + row.background;
      }
      const obligation = terenaUnpaidObligation({
        turn,
        law,
        amount: outcome.amount,
        treasuryCash: outcome.treasuryCash,
        source: "recurring_primary",
        ...(Object.keys(purposes).length ? { purposes } : {}),
      });
      const unpaid = terenaUnpaidPrimaryTransition({
        worldEpoch: epoch,
        turn,
        law,
        obligation,
        rows: outcome.rows,
        totalPrimaryLocal: outcome.totalPrimaryLocal,
        unusedPublicAdvanceLocal: outcome.unusedPublicAdvanceLocal,
      });
      const fenced = await gameStateCollection(tx).updateOne(
        {
          _id: "current",
          preset: "2028-default",
          worldEpochId: epoch,
          currentTurn: clock.currentTurn,
        },
        { $inc: { annualBudgetRevision: 1 } }
      );
      if (fenced.matchedCount !== 1) throw new Error("Fiscal clock changed concurrently");
      const result = await settleTransition(tx, unpaid);
      if (result.status !== "applied" && result.status !== "replayed")
        throw new Error(`Unpaid primary record rolled back: ${result.error ?? result.status}`);
      if (result.status === "applied") {
        const recorded = await federalBudgetCollection(tx).updateOne(
          {
            _id: "TER",
            countryId: "TER",
            "legislativeSupply.revision": supply!.revision,
          },
          {
            $push: { "legislativeSupply.terenaUnpaidObligations": obligation },
            $inc: { "legislativeSupply.revision": 1 },
          }
        );
        if (recorded.matchedCount !== 1)
          throw new Error("Fiscal arrears ledger changed concurrently");
      }
      return {
        status: result.status,
        amount: 0,
        unpaidAmount: obligation.amount,
        shortfall: obligation.shortfall,
      };
    }
    const plan = terenaRecurringPrimary(fundingInput);
    const purposes = plan.legs.length
      ? Object.keys(plan.legs[0].inc ?? {})
          .filter((key) => key.startsWith(`legislativeSupply.cashSpentByTurn.${turn}.`))
          .map((key) => key.split(".").at(-1) as TerenaSpendingPurpose)
      : [];
    const authorityIds = await fenceTerenaFiscalMinistries(tx, law, purposes);
    const fenced = await gameStateCollection(tx).updateOne(
      {
        _id: "current",
        preset: "2028-default",
        worldEpochId: epoch,
        currentTurn: clock.currentTurn,
      },
      { $inc: { annualBudgetRevision: 1 } }
    );
    if (fenced.matchedCount !== 1) throw new Error("Fiscal clock changed concurrently");
    plan.event.meta = { ...plan.event.meta, authoritiesJson: JSON.stringify(authorityIds) };
    const result = await settleTransition(
      tx,
      plan.legs.length ? withTerenaFiscalLedger(plan, "gov_budget_transfer") : plan
    );
    if (result.status !== "applied" && result.status !== "replayed")
      throw new Error(`Primary expenditure rolled back: ${result.error ?? result.status}`);
    return { status: result.status, amount: plan.event.amount! };
  });
}
