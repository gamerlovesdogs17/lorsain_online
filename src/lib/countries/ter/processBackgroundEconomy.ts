import { ObjectId, type Db, type Document } from "mongodb";
import type { GameState } from "@/lib/db/types/gameState";
import { withSessionDb } from "@/lib/db/sessionDb";
import { settleTransition } from "@/lib/banking/settlementJournal";
import type { BankingTransition, TransitionProjection } from "@/lib/banking/rules/boundary";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { centralBanksCollection } from "@/lib/db/repositories/centralBanks";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import {
  BACKGROUND_BUSINESS_SECTORS,
  BACKGROUND_ECONOMY_BOOKS,
  type TerenaBackgroundBookDoc,
  type TerenaBackgroundSectorDoc,
} from "@/lib/db/types/backgroundEconomy";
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
    const book = await tx
      .collection<TerenaBackgroundBookDoc>(BACKGROUND_ECONOMY_BOOKS)
      .findOne({ _id: "TER", countryId: "TER" });
    if (!book) return null;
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
      tx
        .collection<TerenaBackgroundSectorDoc>(BACKGROUND_BUSINESS_SECTORS)
        .find({ countryId: "TER" })
        .toArray(),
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
    const custodyIds = book.sovereignCustodyBondIds ?? [];
    const custodyBonds = await bondsCollection(tx)
      .find(
        custodyIds.length
          ? { _id: { $in: custodyIds.map((id) => new ObjectId(id)) } }
          : { countryId: "TER", issuerType: "sovereign", issuedAtTurn: { $lte: 1 } },
        { projection: { matured: 1, publicFloat: 1, faceValue: 1 } }
      )
      .toArray();
    if (custodyIds.length && custodyBonds.length !== custodyIds.length)
      throw new Error("Background sovereign custody bonds are missing");
    let nativeInstitutionalCustodyLocal = 0;
    for (const bond of custodyBonds) {
      if (bond.matured === true) continue;
      nativeInstitutionalCustodyLocal += (bond.publicFloat ?? 0) * bond.faceValue;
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
      collection: BACKGROUND_ECONOMY_BOOKS,
      filter: { _id: "TER", cycleSequence: book.cycleSequence },
      update: {
        $set: {
          bank: result.book.bank,
          households: result.book.households,
          cycleSequence: result.book.cycleSequence,
          lastProcessedTurn: result.book.lastProcessedTurn,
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
        collection: BACKGROUND_BUSINESS_SECTORS,
        filter: { _id: sector._id, lastProcessedTurn: priorSector.lastProcessedTurn },
        update: {
          $set: {
            employees: sector.employees,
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
            unpaidTaxLocal: sector.unpaidTaxLocal,
            consumptionSalesLastTurnLocal: sector.consumptionSalesLastTurnLocal,
            procurementSalesLastTurnLocal: sector.procurementSalesLastTurnLocal,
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
