import type { Db, Document } from "mongodb";
import type { GameState } from "@/lib/db/types/gameState";
import { withSessionDb } from "@/lib/db/sessionDb";
import { settleTransition } from "@/lib/banking/settlementJournal";
import type { BankingTransition, TransitionProjection } from "@/lib/banking/rules/boundary";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { centralBanksCollection } from "@/lib/db/repositories/centralBanks";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import { macroMetricsCollection } from "@/lib/db/repositories/macroMetrics";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import type { MacroMetricsDoc } from "@/lib/db/types/macroMetrics";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import {
  backgroundBusinessSectorsCollection,
  backgroundEconomyBooksCollection,
} from "@/lib/db/repositories/backgroundEconomy";
import { keptFaceFraction } from "@/lib/sovereignDefault/rules/restructureTerms";
import { applyTerenaBackgroundCycle } from "./rules/backgroundEconomy";
import { TERENA_BACKGROUND_RULES } from "./rules/backgroundEconomyShared";
import snapshot from "./data/terena_provisional_economy_2028.json";

function roundMetric(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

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
    const discretionaryReceipts = await journal
      .find(
        {
          turn: { $in: [turn, turn - 1] },
          status: "applied",
          kind: "terena_authorized_expenditure",
        },
        { projection: { legs: 1, event: 1 } }
      )
      .toArray();
    let nativeDiscretionarySpendingLocal = 0;
    for (const receipt of discretionaryReceipts) {
      const legs: Array<Record<string, unknown>> = Array.isArray(receipt.legs) ? receipt.legs : [];
      const backgroundLeg = legs.find(
        (leg) =>
          leg.kind === "credit" &&
          leg.collection === "centralBanks" &&
          leg.path === "externalBroadMoney"
      );
      if (!backgroundLeg) continue;
      const amount = backgroundLeg.amount;
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0)
        throw new Error("Discretionary fiscal receipt carries an invalid amount");
      nativeDiscretionarySpendingLocal += amount;
    }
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
    // Insolvent-bank depositor-to-equity recapitalization stays gated off until
    // an approved bank-resolution law supplies legal authority. The host does
    // not pass the gate, so runtime worlds remain without this conversion.
    const result = applyTerenaBackgroundCycle({
      turn,
      book,
      sectors,
      policyRatePercent,
      nativeTaxLocal,
      nativePrimarySpentLocal,
      nativeDiscretionarySpendingLocal,
      observedExternalBroadMoneyLocal,
      nativeInstitutionalCustodyLocal,
      nativeSovereignCouponReceiptsLocal,
      nativeSovereignPrincipalReceiptsLocal,
    });
    const now = new Date();
    const [macroDocs, budgetDoc] = await Promise.all([
      macroMetricsCollection<MacroMetricsDoc>(tx).find({ countryId: "TER" }).toArray(),
      federalBudgetCollection(tx).findOne(
        { _id: "TER", countryId: "TER" },
        { projection: { economicFactors: 1 } }
      ),
    ]);
    const snapshotProvinceById = new Map(snapshot.provinces.map((row) => [row.id, row]));
    const householdRegionById = new Map(
      result.book.households.byRegion.map((row) => [row.regionId, row])
    );
    let totalLaborForce = 0;
    for (const doc of macroDocs) {
      const province = snapshotProvinceById.get(doc._id);
      if (!province) continue;
      const labourForce = doc.economic?.laborForce?.value;
      totalLaborForce +=
        typeof labourForce === "number" && Number.isFinite(labourForce) && labourForce > 0
          ? labourForce
          : province.laborForce;
    }
    if (totalLaborForce <= 0) totalLaborForce = snapshot.national.laborForce;
    const totalEmployed = result.book.households.employed;
    const nationalUnemployment = Math.min(
      100,
      Math.max(0, (100 * (totalLaborForce - totalEmployed)) / Math.max(1, totalLaborForce))
    );
    const valueAddedTotal =
      result.sectors.reduce((sum, row) => sum + row.annualValueAddedLocal, 0) || 1;
    const weightedPosture =
      result.sectors.reduce(
        (sum, row) => sum + row.annualValueAddedLocal * (row.pricingPosture ?? 0),
        0
      ) / valueAddedTotal;
    const previousInflation = budgetDoc?.economicFactors?.inflationRate;
    const inflationAnchor =
      typeof previousInflation === "number" && Number.isFinite(previousInflation)
        ? previousInflation
        : snapshot.national.inflationPercent;
    const targetInflation = Math.min(
      25,
      Math.max(0, snapshot.national.inflationPercent + weightedPosture * 100 * 0.5)
    );
    const nextInflation = Math.min(
      25,
      Math.max(0, inflationAnchor + 0.25 * (targetInflation - inflationAnchor))
    );
    const previousGva = book.lastCycle?.grossValueAddedLocal;
    const currentGva = result.summary.grossValueAddedLocal ?? 0;
    const rawGdpGrowth =
      typeof previousGva === "number" && previousGva > 0 && currentGva > 0
        ? Math.min(
            15,
            Math.max(
              -15,
              (currentGva / previousGva - 1) * 100 * TERENA_BACKGROUND_RULES.turnsPerYear
            )
          )
        : snapshot.national.realGdpGrowthPercent;
    const previousGdpGrowth =
      macroDocs.find((doc) => doc._id === "ter_national")?.economic?.gdpGrowth?.value ??
      snapshot.national.realGdpGrowthPercent;
    const nextGdpGrowth = Math.min(
      10,
      Math.max(-10, previousGdpGrowth * 0.85 + rawGdpGrowth * 0.15)
    );
    const baselineMeanWage = snapshot.national.annualMeanGrossWageTrn;
    const currentMeanWage = result.book.households.annualWageBillLocal / Math.max(1, totalEmployed);
    const wageRatio = Math.max(0.2, currentMeanWage / Math.max(1, baselineMeanWage));
    const annualizedWageGrowth = Math.min(
      20,
      Math.max(
        -20,
        (Math.pow(wageRatio, TERENA_BACKGROUND_RULES.turnsPerYear / Math.max(1, turn)) - 1) * 100
      )
    );
    const previousWageGrowth =
      macroDocs.find((doc) => doc._id === "ter_national")?.economic?.wageGrowth?.value ??
      snapshot.national.realGdpGrowthPercent;
    const nextWageGrowth = Math.min(
      20,
      Math.max(-20, previousWageGrowth * 0.9 + annualizedWageGrowth * 0.1)
    );
    const projections: TransitionProjection[] = [
      {
        collection: "centralBanks",
        filter: { _id: "TER", externalBroadMoney: observedExternalBroadMoneyLocal },
        update: { $set: { externalBroadMoney: result.nextExternalBroadMoneyLocal } },
        note: "Background bank broad-money reconciliation",
      },
    ];
    for (const doc of macroDocs) {
      const economic = doc.economic;
      if (!economic) continue;
      const region = householdRegionById.get(doc._id);
      const province = snapshotProvinceById.get(doc._id);
      let unemployment = nationalUnemployment;
      let medianRatio = 1;
      if (region && province) {
        const labourForce =
          typeof economic.laborForce?.value === "number" && economic.laborForce.value > 0
            ? economic.laborForce.value
            : province.laborForce;
        unemployment =
          labourForce > 0
            ? Math.min(
                100,
                Math.max(0, (100 * Math.max(0, labourForce - region.employed)) / labourForce)
              )
            : nationalUnemployment;
        const regionMeanWage =
          region.employed > 0
            ? region.annualWageBillLocal / region.employed
            : province.annualMeanGrossWageTrn;
        medianRatio = Math.min(
          1.5,
          Math.max(0.5, regionMeanWage / Math.max(1, province.annualMeanGrossWageTrn))
        );
      } else {
        medianRatio = Math.min(1.5, Math.max(0.5, wageRatio));
      }
      const sets: Record<string, unknown> = { lastUpdated: now };
      if (typeof economic.unemploymentRate?.value === "number") {
        sets["economic.unemploymentRate.value"] = roundMetric(unemployment);
        sets["economic.unemploymentRate.trend"] = roundMetric(
          unemployment - economic.unemploymentRate.value
        );
      }
      if (typeof economic.medianIncome?.value === "number") {
        const nextMedian = economic.medianIncome.value * medianRatio;
        sets["economic.medianIncome.value"] = roundMetric(nextMedian, 2);
        sets["economic.medianIncome.trend"] = roundMetric(
          nextMedian - economic.medianIncome.value,
          2
        );
      }
      if (typeof economic.gdpGrowth?.value === "number") {
        sets["economic.gdpGrowth.value"] = roundMetric(nextGdpGrowth);
        sets["economic.gdpGrowth.trend"] = roundMetric(nextGdpGrowth - economic.gdpGrowth.value);
      }
      if (typeof economic.wageGrowth?.value === "number") {
        sets["economic.wageGrowth.value"] = roundMetric(nextWageGrowth);
        sets["economic.wageGrowth.trend"] = roundMetric(nextWageGrowth - economic.wageGrowth.value);
      }
      if (typeof economic.costOfLiving?.value === "number") {
        const nextCost = economic.costOfLiving.value * (1 + nextInflation / 100 / 48);
        sets["economic.costOfLiving.value"] = roundMetric(nextCost, 2);
      }
      projections.push({
        collection: "macroMetrics",
        filter: { _id: doc._id, countryId: "TER" },
        update: { $set: sets },
        note: `Background cycle native indicator update for ${doc._id}`,
      });
    }
    if (budgetDoc) {
      projections.push({
        collection: "federalBudget",
        filter: { _id: "TER", countryId: "TER" },
        update: {
          $set: {
            "economicFactors.inflationRate": roundMetric(nextInflation, 2),
            "economicFactors.gdpGrowth": roundMetric(nextGdpGrowth, 2),
            "economicFactors.wageGrowth": roundMetric(nextWageGrowth, 2),
            "economicFactors.lastUpdated": now,
          },
        },
        note: "Background cycle inflation, growth and wage indicator update",
      });
    }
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
            annualGrossOutputLocal: sector.annualGrossOutputLocal ?? 0,
            annualIntermediateConsumptionLocal: sector.annualIntermediateConsumptionLocal ?? 0,
            performingLoansLocal: sector.performingLoansLocal ?? 0,
            delinquentLoansLocal: sector.delinquentLoansLocal ?? 0,
            impairedLoansLocal: sector.impairedLoansLocal ?? 0,
            recoveringLoansLocal: sector.recoveringLoansLocal ?? 0,
            writtenOffClaimsLocal: sector.writtenOffClaimsLocal ?? 0,
            legalForgivenessLocal: sector.legalForgivenessLocal ?? 0,
            restructuringLossLastTurnLocal: sector.restructuringLossLastTurnLocal ?? 0,
            recoveriesLastTurnLocal: sector.recoveriesLastTurnLocal ?? 0,
            recoveriesCumulativeLocal: sector.recoveriesCumulativeLocal ?? 0,
            restructuringsLastTurnLocal: sector.restructuringsLastTurnLocal ?? 0,
            recoveryCleanTurns: sector.recoveryCleanTurns ?? 0,
            unpaidInputsLocal: sector.unpaidInputsLocal ?? 0,
            intermediateConsumptionLastTurnLocal: sector.intermediateConsumptionLastTurnLocal ?? 0,
            intermediateSalesLastTurnLocal: sector.intermediateSalesLastTurnLocal ?? 0,
            finalSalesLastTurnLocal: sector.finalSalesLastTurnLocal ?? 0,
            grossOutputLastTurnLocal: sector.grossOutputLastTurnLocal ?? 0,
            grossValueAddedLastTurnLocal: sector.grossValueAddedLastTurnLocal ?? 0,
            operatingSurplusLastTurnLocal: sector.operatingSurplusLastTurnLocal ?? 0,
            mixedIncomePaidLastTurnLocal: sector.mixedIncomePaidLastTurnLocal ?? 0,
            pricePressureStreak: sector.pricePressureStreak ?? 0,
            priceReliefStreak: sector.priceReliefStreak ?? 0,
            lastPriceActionTurn: sector.lastPriceActionTurn,
            staffingStressStreak: sector.staffingStressStreak ?? 0,
            staffingBoomStreak: sector.staffingBoomStreak ?? 0,
            lastStaffingActionTurn: sector.lastStaffingActionTurn,
            lastStaffingAction: sector.lastStaffingAction ?? null,
            exitedCapacityLocal: sector.exitedCapacityLocal ?? 0,
            businessExitsLastTurnLocal: sector.businessExitsLastTurnLocal ?? 0,
            businessEntriesLastTurnLocal: sector.businessEntriesLastTurnLocal ?? 0,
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
