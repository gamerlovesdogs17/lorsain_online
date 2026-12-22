import type { Db, Document } from "mongodb";
import type { GameState } from "@/lib/db/types/gameState";
import { withSessionDb } from "@/lib/db/sessionDb";
import { settleTransition } from "@/lib/banking/settlementJournal";
import type { BankingTransition, TransitionProjection } from "@/lib/banking/rules/boundary";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { centralBanksCollection } from "@/lib/db/repositories/centralBanks";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import {
  backgroundBusinessSectorsCollection,
  backgroundEconomyBooksCollection,
} from "@/lib/db/repositories/backgroundEconomy";
import { keptFaceFraction } from "@/lib/sovereignDefault/rules/restructureTerms";
import { applyTerenaBackgroundCycle } from "./rules/backgroundEconomy";

export interface TerenaBackgroundCycleOutcome {
  status: "applied" | "replayed";
  turn: number;
  summary: unknown;
}

export async function processTerenaBackgroundEconomy(
  db: Db,
  turn: number,
  state: GameState
): Promise<TerenaBackgroundCycleOutcome | null> {
  if (state.preset !== "2028-default" || state.developmentInitialization?.version !== 1)
    return null;
  return withSessionDb(db, async (tx) => {
    const clock = await gameStateCollection(tx).findOne(
      { _id: "current" },
      { projection: { preset: 1, worldEpochId: 1, currentTurn: 1, processingTargetTurn: 1 } }
    );
    if (clock?.preset !== "2028-default" || !clock.worldEpochId)
      throw new Error("Native Terena clock is required for the background economy");
    if (turn !== clock.currentTurn && turn !== clock.processingTargetTurn)
      throw new Error("Background economy cannot advance the native clock");
    const book = await backgroundEconomyBooksCollection(tx).findOne({
      _id: "TER",
      countryId: "TER",
    });
    if (!book) return null;
    if (book.version !== 1 || !book.opening)
      throw new Error("Background economy book version is not supported");
    if (book.lastProcessedTurn >= turn)
      throw new Error("Background economy turn was already processed");
    const epoch = clock.worldEpochId;
    const journal = bankMoneyMovesCollection<Document & { _id: string }>(tx);
    const cycleKey = `terena-background-cycle:${epoch}:${turn}`;
    const prior = await journal.findOne({ _id: cycleKey }, { projection: { status: 1, event: 1 } });
    if (prior) {
      if (prior.status !== "applied")
        throw new Error("Unfinished background economy settlement requires recovery");
      const summaryJson = prior.event?.meta?.summaryJson;
      return {
        status: "replayed" as const,
        turn,
        summary: typeof summaryJson === "string" ? JSON.parse(summaryJson) : null,
      };
    }
    const taxKey = `terena-background-tax:${epoch}:${turn}`;
    const primaryKey = `terena-recurring-primary:${epoch}:${turn}`;
    const receipts = await journal
      .find({ _id: { $in: [taxKey, primaryKey] } }, { projection: { _id: 1, status: 1, event: 1 } })
      .toArray();
    for (const receipt of receipts) {
      if (receipt.status !== "applied")
        throw new Error(`Background economy depends on an unfinished receipt: ${receipt._id}`);
    }
    const receiptAmount = (id: string): number => {
      const row = receipts.find((entry) => entry._id === id);
      if (!row) return 0;
      const amount = row.event?.amount;
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0)
        throw new Error(`Applied receipt ${id} carries no finite amount`);
      return amount;
    };
    const nativeTaxLocal = receiptAmount(taxKey);
    const nativePrimarySpentLocal = receiptAmount(primaryKey);
    const [bankDoc, sectors] = await Promise.all([
      centralBanksCollection(tx).findOne(
        { _id: "TER", countryId: "TER" },
        { projection: { externalBroadMoney: 1, primeRate: 1 } }
      ),
      backgroundBusinessSectorsCollection(tx).find({ countryId: "TER" }).toArray(),
    ]);
    const observedExternalBroadMoneyLocal = bankDoc?.externalBroadMoney;
    if (
      typeof observedExternalBroadMoneyLocal !== "number" ||
      !Number.isFinite(observedExternalBroadMoneyLocal) ||
      sectors.length === 0
    )
      throw new Error("Native broad money or background sector books are unavailable");
    const policyRatePercent =
      typeof bankDoc?.primeRate === "number" && Number.isFinite(bankDoc.primeRate)
        ? bankDoc.primeRate
        : 4.5;
    const sovereignBonds = await bondsCollection(tx)
      .find(
        { countryId: "TER", issuerType: "sovereign", publicFloat: { $gt: 0 } },
        {
          projection: {
            matured: 1,
            defaulted: 1,
            publicFloat: 1,
            faceValue: 1,
            restructureHaircutPercent: 1,
          },
        }
      )
      .toArray();
    let nativeInstitutionalCustodyLocal = 0;
    for (const bond of sovereignBonds) {
      if (bond.matured === true || bond.defaulted === true) continue;
      nativeInstitutionalCustodyLocal +=
        (bond.publicFloat ?? 0) * bond.faceValue * keptFaceFraction(bond.restructureHaircutPercent);
    }
    const settlementCursor = book.sovereignSettlementTurn ?? Math.max(0, book.lastProcessedTurn);
    const sovereignReceipts = await journal
      .find(
        {
          turn: { $gt: settlementCursor, $lt: turn },
          status: "applied",
          kind: {
            $in: [
              "sovereign_coupon_funded_payout",
              "sovereign_coupon_funded_batch_payout",
              "sovereign_maturity_payout",
            ],
          },
        },
        { projection: { kind: 1, legs: 1 } }
      )
      .toArray();
    let nativeSovereignCouponReceiptsLocal = 0;
    let nativeSovereignPrincipalReceiptsLocal = 0;
    for (const receipt of sovereignReceipts) {
      const legs: Array<Record<string, unknown>> = Array.isArray(receipt.legs) ? receipt.legs : [];
      for (const leg of legs) {
        if (leg.kind !== "credit") continue;
        if (leg.collection !== "bondMarketPools" || leg.path !== "cashLocal") continue;
        const filter = leg.filter as Record<string, unknown> | undefined;
        if (String(filter?._id ?? "TRN") !== "TRN") continue;
        const amount = leg.amount;
        if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0)
          throw new Error("Sovereign settlement receipt carries an invalid pool amount");
        if (receipt.kind === "sovereign_maturity_payout")
          nativeSovereignPrincipalReceiptsLocal += amount;
        else nativeSovereignCouponReceiptsLocal += amount;
      }
    }
    const result = applyTerenaBackgroundCycle({
      turn,
      book,
      sectors,
      policyRatePercent,
      nativeTaxLocal,
      nativePrimarySpentLocal,
      observedExternalBroadMoneyLocal,
      nativeInstitutionalCustodyLocal,
      nativeSovereignCouponReceiptsLocal,
      nativeSovereignPrincipalReceiptsLocal,
    });
    const now = new Date();
    const projections: TransitionProjection[] = [
      {
        collection: "centralBanks",
        filter: { _id: "TER", externalBroadMoney: observedExternalBroadMoneyLocal },
        update: { $set: { externalBroadMoney: result.nextExternalBroadMoneyLocal } },
        note: "Background bank broad-money reconciliation",
      },
    ];
    projections.push({
      collection: "backgroundEconomyBooks",
      filter: { _id: "TER", cycleSequence: book.cycleSequence },
      update: {
        $set: {
          bank: result.book.bank,
          households: result.book.households,
          cycleSequence: result.book.cycleSequence,
          lastProcessedTurn: result.book.lastProcessedTurn,
          sovereignSettlementTurn: result.book.sovereignSettlementTurn,
          lastObservedExternalBroadMoneyLocal: result.book.lastObservedExternalBroadMoneyLocal,
          lastCycle: result.book.lastCycle,
          recentCycles: result.book.recentCycles,
          updatedAt: now,
        },
      },
      note: "Background commercial bank, household and cycle books",
    });
    const priorSectors = new Map(sectors.map((row) => [row._id, row]));
    for (const sector of result.sectors) {
      const priorSector = priorSectors.get(sector._id);
      if (!priorSector) throw new Error("Background sector disappeared during settlement");
      projections.push({
        collection: "backgroundBusinessSectors",
        filter: { _id: sector._id, lastProcessedTurn: priorSector.lastProcessedTurn },
        update: {
          $set: {
            employees: sector.employees,
            annualValueAddedLocal: sector.annualValueAddedLocal,
            annualCapacityLocal: sector.annualCapacityLocal,
            annualLabourIncomeLocal: sector.annualLabourIncomeLocal,
            depositsLocal: sector.depositsLocal,
            loansLocal: sector.loansLocal,
            loanRatePercent: sector.loanRatePercent,
            loanStatus: sector.loanStatus,
            arrearsPrincipalLocal: sector.arrearsPrincipalLocal,
            arrearsInterestLocal: sector.arrearsInterestLocal,
            arrearsTurns: sector.arrearsTurns,
            realizedLossesLocal: sector.realizedLossesLocal,
            unpaidPayrollLocal: sector.unpaidPayrollLocal,
            wageArrearsLocal: sector.wageArrearsLocal,
            unpaidTaxLocal: sector.unpaidTaxLocal,
            consumptionSalesLastTurnLocal: sector.consumptionSalesLastTurnLocal,
            procurementSalesLastTurnLocal: sector.procurementSalesLastTurnLocal,
            investmentSalesLastTurnLocal: sector.investmentSalesLastTurnLocal,
            revenueLastTurnLocal: sector.revenueLastTurnLocal,
            payrollLastTurnLocal: sector.payrollLastTurnLocal,
            taxesLastTurnLocal: sector.taxesLastTurnLocal,
            interestLastTurnLocal: sector.interestLastTurnLocal,
            principalLastTurnLocal: sector.principalLastTurnLocal,
            investmentLastTurnLocal: sector.investmentLastTurnLocal,
            operatingExpensesLastTurnLocal: sector.operatingExpensesLastTurnLocal,
            netCashFlowLastTurnLocal: sector.netCashFlowLastTurnLocal,
            creditLossesLastTurnLocal: sector.creditLossesLastTurnLocal,
            originationsLastTurnLocal: sector.originationsLastTurnLocal,
            pricingPosture: sector.pricingPosture ?? 0,
            capacityUtilizationLastTurn: sector.capacityUtilizationLastTurn ?? 0,
            regions: sector.regions,
            lastProcessedTurn: sector.lastProcessedTurn,
          },
        },
        note: `Background business sector ${sector.sectorType}`,
      });
    }
    const transition: BankingTransition = {
      key: cycleKey,
      kind: "terena_background_cycle",
      turn,
      currency: "TRN",
      legs: [],
      projections,
      event: {
        kind: "monetary.executed",
        command: "terena.backgroundCycle",
        subjectType: "country",
        subjectId: "TER",
        amount: result.summary.payrollPaidLocal + result.summary.consumptionLocal,
        meta: {
          summaryJson: JSON.stringify(result.summary),
          cycleSequence: result.book.cycleSequence,
        },
      },
    };
    const settled = await settleTransition(tx, transition);
    if (settled.status !== "applied" && settled.status !== "replayed")
      throw new Error(
        `Background economy settlement rolled back: ${settled.error ?? settled.status}`
      );
    return { status: settled.status, turn, summary: result.summary };
  });
}
