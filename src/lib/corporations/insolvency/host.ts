import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import { logger } from "@/lib/observability/logger";
import type { BankLoan } from "@/lib/db/types/bank";
import type { Bond } from "@/lib/db/types/bond";
import type { Corporation, CorporateSector } from "@/lib/db/types/corporation";
import type { CurrencyCode } from "@/lib/constants/currencyCodes";
import type { CorporateWorkoutPlan, CorporateWorkoutState } from "@/lib/db/types/corporateWorkout";
import type { ProducerPayable } from "@/lib/market/producerMarket/payablesRules";
import { afterCommit, withSessionDb } from "@/lib/db/sessionDb";
import { corporationsCollection } from "@/lib/db/repositories/corporations";
import { corporateSectorsCollection } from "@/lib/db/repositories/corporateSectors";
import { bankLoansCollection } from "@/lib/db/repositories/bankLoans";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import { producerEconomyAccountsCollection } from "@/lib/db/repositories/producerEconomyAccounts";
import { gameConfigCollection } from "@/lib/db/repositories/gameConfig";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import {
  anchorToCorpLiquidCapital,
  fxRateForCorpFromMap,
  loadFxRatesByCurrency,
} from "@/lib/currency/corporationCapital";
import { loadWorldEraUnitScale } from "@/lib/currency/gdpAnchorRate";
import { sumSectorBookValueAnchor } from "@/lib/corporations/sectorProfitBasis";
import { producerPayablesAnchor } from "@/lib/corporations/rules/liabilities";
import { hasProducerDistress } from "@/lib/nationalization/rules/fundedOwnership";
import { PRODUCER_CREDIT_STUCK_TURNS } from "@/lib/market/producerMarket/producerCreditRules";
import { corporateCashArrearsAnchor } from "@/lib/bonds/corporateCredit";
import { sumNonMaturedBondPrincipal } from "@/lib/bonds/corporateBondDefault";
import { dissolveClaimBlockForLiquidation } from "./rules";
import { executeCorporationBondDefaultDissolution } from "@/lib/bonds/executeCorporationBondDefaultDissolution";
import { recordAudit } from "@/lib/audit/recordAudit";
import { createNotifications, type NotificationInput } from "@/lib/notifications";
import {
  applyRecoveryObservations,
  appendWorkoutEvent,
  assessCorporateDistress,
  bankLoanRestructureTerms,
  buildCorporateRestructurePlan,
  CORPORATE_WORKOUT_RULES,
  liquidationDistribution,
  type CorporateDistressAssessment,
  type RestructureClaimInput,
} from "./rules";

const MAX_CORPORATE_WORKOUTS_PER_TURN = 24;

type WorkoutCorporation = Pick<
  Corporation,
  | "_id"
  | "name"
  | "countryId"
  | "ceoType"
  | "userId"
  | "ceoId"
  | "caretakerCeo"
  | "countryOwnerId"
  | "ownershipState"
  | "suspended"
  | "bankCharter"
  | "liquidCapital"
  | "liquidCurrencyCode"
  | "producerPayables"
  | "operatingCashArrearsByCurrency"
  | "federalTaxArrearsAnchorByCountry"
  | "financialDistressSinceTurn"
  | "nppInsolventSinceTurn"
  | "earningsHistory"
  | "shareEscrowBalance"
  | "pendingOperatingCash"
  | "pendingCompensationRecoveries"
  | "bankTreasuryEscrows"
  | "bankSovereignEscrows"
  | "corporateWorkout"
>;

interface WorkoutContext {
  assessment: CorporateDistressAssessment;
  fxByCurrency: ReadonlyMap<CurrencyCode, number>;
  stuckTurns: number;
  localPerAnchor: number;
  annualEarningsAnchor: number;
  assetBookAnchor: number;
  loans: BankLoan[];
  bonds: Bond[];
  cashAnchor: number;
  payablesAnchor: number;
  operatingArrearsAnchor: number;
  taxArrearsAnchor: number;
  bankLoansAnchor: number;
  bondDebtAnchor: number;
}

export interface CorporateWorkoutActionResult {
  ok: boolean;
  reason?: string;
  corporationId: string;
  stage?: CorporateWorkoutState["stage"];
  legalForgivenessAnchor?: number;
  accountingWriteOffAnchor?: number;
  recoveredAnchor?: number;
  paidAnchor?: number;
  exited?: boolean;
  plan?: CorporateWorkoutPlan;
}

function ownerKindOf(corp: Pick<Corporation, "ceoType" | "caretakerCeo">): "player" | "npp" {
  return corp.ceoType === "npp" && !corp.caretakerCeo ? "npp" : "player";
}

function defaultWorkoutState(turn: number): CorporateWorkoutState {
  return {
    stage: "performing",
    sinceTurn: turn,
    lastReviewedTurn: 0,
    distressTurns: 0,
    restructuringCount: 0,
    cleanTurns: 0,
    cumulativeLegalForgivenessAnchor: 0,
    cumulativeAccountingWriteOffAnchor: 0,
    cumulativeRecoveredAnchor: 0,
    history: [],
  };
}

function loanRateFor(currency: string, fxByCurrency: ReadonlyMap<CurrencyCode, number>): number {
  const rate = fxByCurrency.get(currency as CurrencyCode);
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0)
    throw new Error(`Missing FX rate for loan currency ${currency}`);
  return rate;
}

function activeCorpLoans(loans: readonly BankLoan[]): BankLoan[] {
  return loans.filter(
    (loan) =>
      !["repaid", "rejected", "pending"].includes(loan.status) &&
      Number.isFinite(loan.outstanding) &&
      loan.outstanding > 0.000001
  );
}

function buildContext(input: {
  corp: WorkoutCorporation;
  loans: BankLoan[];
  bonds: Bond[];
  sectors: readonly CorporateSector[];
  fxByCurrency: ReadonlyMap<CurrencyCode, number>;
  currentYear: number;
  unitScale: number;
  stuckTurns: number;
  turn: number;
}): WorkoutContext {
  const { corp, loans, bonds, sectors, fxByCurrency, turn } = input;
  const localPerAnchor = fxRateForCorpFromMap(corp, fxByCurrency);
  const cashAnchor = (corp.liquidCapital ?? 0) / localPerAnchor;
  const payablesAnchor = producerPayablesAnchor(corp.producerPayables?.claims);
  const operatingArrearsAnchor = corporateCashArrearsAnchor({
    operatingByCurrency: corp.operatingCashArrearsByCurrency,
    federalTaxByCountryAnchor: {},
    fxByCurrency,
  });
  const taxArrearsAnchor = Object.values(corp.federalTaxArrearsAnchorByCountry ?? {}).reduce(
    (sum, value) => sum + Math.max(0, Number.isFinite(value) ? value : 0),
    0
  );
  const activeLoans = activeCorpLoans(loans);
  const bankLoansAnchor = activeLoans.reduce(
    (sum, loan) => sum + loan.outstanding / loanRateFor(loan.currency, fxByCurrency),
    0
  );
  const bondDebtAnchor = sumNonMaturedBondPrincipal(bonds, fxByCurrency);
  const assetBookAnchor = sumSectorBookValueAnchor(sectors, input.currentYear, input.unitScale);
  const annualEarningsAnchor = corp.earningsHistory?.at(-1) ?? 0;
  const assessment = assessCorporateDistress({
    liquidCapitalLocal: corp.liquidCapital ?? 0,
    localPerAnchor,
    payablesAnchor,
    operatingArrearsAnchor,
    taxArrearsAnchor,
    bankLoansAnchor,
    bondDebtAnchor,
    assetBookAnchor,
    annualEarningsAnchor,
    hasDefaultedLoan: activeLoans.some((loan) => loan.status === "defaulted"),
    hasDefaultedBond: bonds.some((bond) => !bond.matured && bond.defaulted === true),
    hasStuckPayables: hasProducerDistress(corp.producerPayables, turn, input.stuckTurns),
    turn,
    ownerKind: ownerKindOf(corp),
    prior: corp.corporateWorkout,
  });
  return {
    assessment,
    fxByCurrency,
    stuckTurns: input.stuckTurns,
    localPerAnchor,
    annualEarningsAnchor,
    assetBookAnchor,
    loans: activeLoans,
    bonds,
    cashAnchor,
    payablesAnchor,
    operatingArrearsAnchor,
    taxArrearsAnchor,
    bankLoansAnchor,
    bondDebtAnchor,
  };
}

async function loadContexts(
  db: Db,
  corps: readonly WorkoutCorporation[],
  turn: number
): Promise<Map<string, WorkoutContext>> {
  if (corps.length === 0) return new Map();
  const ids = corps.map((corp) => corp._id);
  const [loans, bonds, sectors, fxByCurrency, world, config, unitScale] = await Promise.all([
    bankLoansCollection(db)
      .find(
        { borrowerType: "corporation", borrowerId: { $in: ids } },
        {
          projection: {
            _id: 1,
            borrowerId: 1,
            bankCorporationId: 1,
            charteredTurn: 1,
            currency: 1,
            outstanding: 1,
            ratePercent: 1,
            termTurns: 1,
            status: 1,
            arrearsTurns: 1,
            unpaidInterest: 1,
            originatedTurn: 1,
            lastProcessedTurn: 1,
            workoutRestructuredAtTurn: 1,
            workoutLegalForgivenessLocal: 1,
            workoutLiquidatedAtTurn: 1,
          },
        }
      )
      .toArray(),
    bondsCollection(db)
      .find(
        { corporationId: { $in: ids }, matured: false, issuerType: { $ne: "sovereign" } },
        {
          projection: {
            _id: 1,
            corporationId: 1,
            matured: 1,
            defaulted: 1,
            faceValue: 1,
            totalIssued: 1,
            currencyCode: 1,
            countryId: 1,
          },
        }
      )
      .toArray(),
    corporateSectorsCollection<CorporateSector>(db)
      .find(
        { corporationId: { $in: ids } },
        {
          projection: {
            corporationId: 1,
            sectorType: 1,
            strategyId: 1,
            capitalStock: 1,
            capacityBookAnchor: 1,
            constructionInProgressAnchor: 1,
          },
        }
      )
      .toArray(),
    loadFxRatesByCurrency(db),
    gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { currentYear: 1, currentTurn: 1 } }
    ),
    gameConfigCollection(db).findOne(
      { _id: "default" },
      { projection: { producerCreditStuckTurns: 1 } }
    ),
    loadWorldEraUnitScale(db),
  ]);
  const loansByCorp = new Map<string, BankLoan[]>();
  for (const loan of loans) {
    if (!loan.borrowerId) continue;
    const key = loan.borrowerId.toHexString();
    const rows = loansByCorp.get(key) ?? [];
    rows.push(loan);
    loansByCorp.set(key, rows);
  }
  const bondsByCorp = new Map<string, Bond[]>();
  for (const bond of bonds) {
    if (!bond.corporationId) continue;
    const key = bond.corporationId.toHexString();
    const rows = bondsByCorp.get(key) ?? [];
    rows.push(bond);
    bondsByCorp.set(key, rows);
  }
  const sectorsByCorp = new Map<string, CorporateSector[]>();
  for (const sector of sectors) {
    const key = sector.corporationId.toHexString();
    const rows = sectorsByCorp.get(key) ?? [];
    rows.push(sector);
    sectorsByCorp.set(key, rows);
  }
  const currentYear =
    typeof world?.currentYear === "number" && Number.isFinite(world.currentYear)
      ? world.currentYear
      : 2028;
  const stuckTurns =
    typeof config?.producerCreditStuckTurns === "number" &&
    Number.isInteger(config.producerCreditStuckTurns) &&
    config.producerCreditStuckTurns >= 1
      ? config.producerCreditStuckTurns
      : PRODUCER_CREDIT_STUCK_TURNS;
  const out = new Map<string, WorkoutContext>();
  for (const corp of corps) {
    const key = corp._id.toHexString();
    out.set(
      key,
      buildContext({
        corp,
        loans: loansByCorp.get(key) ?? [],
        bonds: bondsByCorp.get(key) ?? [],
        sectors: sectorsByCorp.get(key) ?? [],
        fxByCurrency,
        currentYear,
        unitScale,
        stuckTurns,
        turn,
      })
    );
  }
  return out;
}

function workoutCorpFilter() {
  return {
    countryOwnerId: { $exists: false },
    ownershipState: { $ne: "stateOwned" as const },
    suspended: { $ne: true },
    bankCharter: { $exists: false },
  };
}

const WORKOUT_CORP_PROJECTION = {
  _id: 1,
  name: 1,
  countryId: 1,
  ceoType: 1,
  userId: 1,
  ceoId: 1,
  caretakerCeo: 1,
  countryOwnerId: 1,
  ownershipState: 1,
  suspended: 1,
  bankCharter: 1,
  liquidCapital: 1,
  liquidCurrencyCode: 1,
  producerPayables: 1,
  operatingCashArrearsByCurrency: 1,
  federalTaxArrearsAnchorByCountry: 1,
  financialDistressSinceTurn: 1,
  nppInsolventSinceTurn: 1,
  earningsHistory: 1,
  shareEscrowBalance: 1,
  pendingOperatingCash: 1,
  pendingCompensationRecoveries: 1,
  bankTreasuryEscrows: 1,
  bankSovereignEscrows: 1,
  corporateWorkout: 1,
} as const;

function recoveryObservations(
  corp: WorkoutCorporation,
  ctx: WorkoutContext
): { claimId: string; remainingAnchor: number }[] {
  const plan = corp.corporateWorkout?.plan;
  if (!plan) return [];
  const payables = new Map(
    (corp.producerPayables?.claims ?? []).map((claim) => [claim.id, claim.amount])
  );
  const loans = new Map(ctx.loans.map((loan) => [loan._id.toHexString(), loan]));
  return plan.claims.map((claim) => {
    if (claim.kind === "supplier") {
      return { claimId: claim.claimId, remainingAnchor: payables.get(claim.claimId) ?? 0 };
    }
    const loan = loans.get(claim.claimId);
    if (!loan) return { claimId: claim.claimId, remainingAnchor: 0 };
    const rate = loanRateFor(loan.currency, ctx.fxByCurrency);
    return { claimId: claim.claimId, remainingAnchor: loan.outstanding / rate };
  });
}

function buildNextState(
  prior: CorporateWorkoutState | undefined,
  ctx: WorkoutContext,
  turn: number,
  recoveredThisTurn: number
): CorporateWorkoutState {
  const base = prior ? structuredClone(prior) : defaultWorkoutState(turn);
  const { assessment } = ctx;
  const priorStage = prior?.stage;
  const stageChanged = priorStage !== assessment.stage;
  const next: CorporateWorkoutState = {
    ...base,
    stage: assessment.stage,
    sinceTurn: assessment.sinceTurn,
    lastReviewedTurn: turn,
    distressTurns: assessment.distressTurns,
    cleanTurns: assessment.cleanTurns,
    cumulativeRecoveredAnchor: base.cumulativeRecoveredAnchor + recoveredThisTurn,
    history: base.history ?? [],
  };
  if (recoveredThisTurn > 0.0001) {
    next.history = appendWorkoutEvent(next.history, {
      turn,
      event: "recovery_payment",
      note: "Restructured claims were paid down from company cash.",
      recoveredAnchor: recoveredThisTurn,
    });
  }
  if (assessment.recovered) {
    next.stage = "performing";
    delete next.plan;
    next.cleanTurns = 0;
    next.recoveryStartedTurn = undefined;
    next.history = appendWorkoutEvent(next.history, {
      turn,
      event: "recovered",
      note: "The company completed its recovery period and returned to performing status.",
    });
  } else if (stageChanged && assessment.stage !== "performing") {
    const note =
      assessment.stage === "delinquent"
        ? "The company entered delinquency after missed or shrinking obligations."
        : assessment.stage === "impaired"
          ? "The company is impaired and needs a debt restructuring."
          : assessment.stage === "liquidating"
            ? "The company is deeply insolvent and is a candidate for liquidation."
            : "The company is recovering under its restructuring plan.";
    next.history = appendWorkoutEvent(next.history, {
      turn,
      event: assessment.stage,
      note,
    });
  }
  if (assessment.recovered) delete next.plan;
  return next;
}

/** Runs the native corporate workout sweep for one turn. */
export async function processCorporateWorkouts(
  db: Db,
  turn: number
): Promise<{ reviewed: number; restructured: number; liquidated: number; recovered: number }> {
  const defaultedBonds = await bondsCollection(db).distinct("corporationId", {
    matured: false,
    defaulted: true,
    issuerType: { $ne: "sovereign" },
  });
  const defaultedLoans = await bankLoansCollection(db).distinct("borrowerId", {
    borrowerType: "corporation",
    status: "defaulted",
  });
  const defaultedIds = [...defaultedBonds, ...defaultedLoans].filter(
    (id): id is ObjectId => id instanceof ObjectId
  );
  const signaledFilter = {
    ...workoutCorpFilter(),
    $or: [
      { corporateWorkout: { $exists: true } },
      { liquidCapital: { $lt: 0 } },
      { financialDistressSinceTurn: { $exists: true } },
      { nppInsolventSinceTurn: { $exists: true } },
      { "producerPayables.claims.notShrinkingSince": { $exists: true } },
    ],
  };
  const [signaled, flagged] = await Promise.all([
    corporationsCollection<WorkoutCorporation>(db)
      .find(signaledFilter, { projection: WORKOUT_CORP_PROJECTION })
      .limit(400)
      .toArray(),
    defaultedIds.length
      ? corporationsCollection<WorkoutCorporation>(db)
          .find(
            { ...workoutCorpFilter(), _id: { $in: defaultedIds } },
            { projection: WORKOUT_CORP_PROJECTION }
          )
          .limit(200)
          .toArray()
      : Promise.resolve([]),
  ]);
  const byId = new Map<string, WorkoutCorporation>();
  for (const corp of [...signaled, ...flagged]) byId.set(corp._id.toHexString(), corp);
  const corps = [...byId.values()];
  if (corps.length === 0) return { reviewed: 0, restructured: 0, liquidated: 0, recovered: 0 };

  const contexts = await loadContexts(db, corps, turn);
  const ops: AnyBulkWriteOperation<Corporation>[] = [];
  const actions: Array<{ corp: WorkoutCorporation; action: "restructure" | "liquidate" }> = [];
  let recoveredCount = 0;

  for (const corp of corps) {
    const key = corp._id.toHexString();
    const ctx = contexts.get(key);
    if (!ctx) continue;
    if (corp.corporateWorkout?.lastReviewedTurn === turn) continue;
    let recovery = 0;
    let prior = corp.corporateWorkout;
    if (prior?.plan) {
      const result = applyRecoveryObservations(prior.plan, recoveryObservations(corp, ctx), turn);
      if (result.recoveredAnchor > 0) recovery = result.recoveredAnchor;
      prior = { ...prior, plan: result.plan };
      ctx.assessment = assessCorporateDistress({
        liquidCapitalLocal: corp.liquidCapital ?? 0,
        localPerAnchor: ctx.localPerAnchor,
        payablesAnchor: ctx.payablesAnchor,
        operatingArrearsAnchor: ctx.operatingArrearsAnchor,
        taxArrearsAnchor: ctx.taxArrearsAnchor,
        bankLoansAnchor: ctx.bankLoansAnchor,
        bondDebtAnchor: ctx.bondDebtAnchor,
        assetBookAnchor: ctx.assetBookAnchor,
        annualEarningsAnchor: ctx.annualEarningsAnchor,
        hasDefaultedLoan: ctx.loans.some((loan) => loan.status === "defaulted"),
        hasDefaultedBond: ctx.bonds.some((bond) => !bond.matured && bond.defaulted === true),
        hasStuckPayables: hasProducerDistress(corp.producerPayables, turn, ctx.stuckTurns),
        turn,
        ownerKind: ownerKindOf(corp),
        prior,
      });
    }
    const next = buildNextState(prior, ctx, turn, recovery);
    if (next.stage === "recovering" && (prior?.plan?.cleanTurns ?? 0) !== next.cleanTurns) {
      next.history = appendWorkoutEvent(next.history, {
        turn,
        event: "recovering",
        note: "A clean payment turn advanced the recovery period.",
      });
    }
    if (ctx.assessment.recovered) recoveredCount += 1;
    ops.push({
      updateOne: {
        filter: { _id: corp._id, ...workoutCorpFilter() },
        update: { $set: { corporateWorkout: next } },
      },
    });
    const ownerKind = ownerKindOf(corp);
    if (ownerKind === "npp") {
      if (ctx.assessment.shouldAutoRestructure) actions.push({ corp, action: "restructure" });
      else if (ctx.assessment.shouldAutoLiquidate) actions.push({ corp, action: "liquidate" });
    }
  }
  if (ops.length > 0) {
    await corporationsCollection(db).bulkWrite(ops, { ordered: false });
  }

  let restructured = 0;
  let liquidated = 0;
  let acted = 0;
  for (const { corp, action } of actions) {
    if (acted >= MAX_CORPORATE_WORKOUTS_PER_TURN) break;
    acted += 1;
    try {
      const result =
        action === "restructure"
          ? await restructureCorporation(db, corp._id, turn, { source: "turn" })
          : await liquidateCorporation(db, corp._id, turn, { source: "turn" });
      if (result.ok && action === "restructure") restructured += 1;
      if (result.ok && action === "liquidate" && result.exited) liquidated += 1;
    } catch (error) {
      logger.error("corporateWorkouts", `${action} failed for ${corp._id}`, error);
    }
  }
  return { reviewed: corps.length, restructured, liquidated, recovered: recoveredCount };
}

async function loadWorkoutCorp(
  db: Db,
  corporationId: ObjectId
): Promise<WorkoutCorporation | null> {
  return corporationsCollection<WorkoutCorporation>(db).findOne(
    { _id: corporationId, ...workoutCorpFilter() },
    { projection: WORKOUT_CORP_PROJECTION }
  );
}

function buildClaimInputs(corp: WorkoutCorporation, ctx: WorkoutContext): RestructureClaimInput[] {
  const supplierClaims: RestructureClaimInput[] = (corp.producerPayables?.claims ?? []).map(
    (claim) => ({
      kind: "supplier" as const,
      claimId: claim.id,
      creditorId: claim.creditorAccountId,
      amountAnchor: claim.amount,
    })
  );
  const bankClaims: RestructureClaimInput[] = ctx.loans.map((loan) => {
    const rate = loanRateFor(loan.currency, ctx.fxByCurrency);
    return {
      kind: "bank" as const,
      claimId: loan._id.toHexString(),
      creditorId: loan.bankCorporationId.toHexString(),
      currency: loan.currency,
      amountAnchor: loan.outstanding / rate,
      amountLocal: loan.outstanding,
      alreadyWrittenOff: loan.status === "defaulted",
    };
  });
  return [...supplierClaims, ...bankClaims];
}

/** Applies a ratified creditor workout to supplier payables and bank loans. */
export async function restructureCorporation(
  db: Db,
  corporationId: ObjectId,
  turn: number,
  options: { source: "turn" | "api"; actorCharacterId?: string } = { source: "turn" }
): Promise<CorporateWorkoutActionResult> {
  return withSessionDb(db, async (tx) => {
    const corp = await loadWorkoutCorp(tx, corporationId);
    if (!corp)
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason: "Corporation not found",
      };
    if (corp.corporateWorkout?.lastRestructureTurn === turn)
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason: "The company was already restructured this turn.",
      };
    if (corp.corporateWorkout?.stage === "liquidating")
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason: "A company in liquidation cannot adopt a new restructuring plan.",
      };
    const contexts = await loadContexts(tx, [corp], turn);
    const ctx = contexts.get(corp._id.toHexString());
    if (!ctx)
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason: "Distress data is unavailable.",
      };
    const ownerKind = ownerKindOf(corp);
    if (
      options.source === "turn" &&
      !(
        ownerKind === "npp" &&
        ctx.assessment.stage === "impaired" &&
        ctx.assessment.shouldAutoRestructure
      )
    )
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason: "No automatic restructuring is due.",
      };
    if (
      options.source === "api" &&
      !ctx.assessment.canPlayerRestructure &&
      ctx.assessment.stage !== "impaired"
    )
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason: "The company is not eligible for a restructuring plan yet.",
      };
    const claims = buildClaimInputs(corp, ctx);
    const prior = corp.corporateWorkout ?? defaultWorkoutState(turn);
    const built = buildCorporateRestructurePlan({
      claims,
      cashAnchor: ctx.cashAnchor,
      assetBookAnchor: ctx.assetBookAnchor,
      netWorthAnchor: ctx.assessment.netWorthAnchor,
      annualEarningsAnchor: ctx.annualEarningsAnchor,
      priorRestructuringCount: prior.restructuringCount,
      turn,
      planId: `corporate-workout:${corp._id.toString()}:${turn}`,
    });
    if (!built.ok)
      return { ok: false, corporationId: corporationId.toString(), reason: built.reason };
    const plan = built.plan;
    const supplierPlan = new Map(
      plan.claims
        .filter((claim) => claim.kind === "supplier")
        .map((claim) => [claim.claimId, claim])
    );
    const nextClaims: ProducerPayable[] = [];
    for (const claim of corp.producerPayables?.claims ?? []) {
      const planned = supplierPlan.get(claim.id);
      const amount = planned ? planned.remainingAnchor : claim.amount;
      if (amount <= 0.000001) continue;
      const { notShrinkingSince: _cleared, ...rest } = claim;
      nextClaims.push({ ...rest, amount });
    }
    const bankPlan = new Map(
      plan.claims.filter((claim) => claim.kind === "bank").map((claim) => [claim.claimId, claim])
    );
    const loanOps: AnyBulkWriteOperation<BankLoan>[] = [];
    const bankDeltas = new Map<string, number>();
    for (const loan of ctx.loans) {
      const planned = bankPlan.get(loan._id.toHexString());
      if (!planned) continue;
      const rate = loanRateFor(loan.currency, ctx.fxByCurrency);
      const remainingLocal = planned.remainingLocal ?? planned.remainingAnchor * rate;
      const terms = bankLoanRestructureTerms(loan, remainingLocal);
      const forgivenLocal = Math.max(0, loan.outstanding - remainingLocal);
      loanOps.push({
        updateOne: {
          filter: { _id: loan._id },
          update: {
            $set: {
              outstanding: remainingLocal,
              status: terms.status,
              termTurns: terms.termTurns,
              ratePercent: terms.ratePercent,
              arrearsTurns: 0,
              unpaidInterest: 0,
              workoutRestructuredAtTurn: turn,
              workoutLegalForgivenessLocal:
                (loan.workoutLegalForgivenessLocal ?? 0) + forgivenLocal,
            },
          },
        },
      });
      const bankId = loan.bankCorporationId.toHexString();
      const delta = loan.status === "defaulted" ? remainingLocal : -forgivenLocal;
      bankDeltas.set(bankId, (bankDeltas.get(bankId) ?? 0) + delta);
    }
    if (loanOps.length > 0) await bankLoansCollection(tx).bulkWrite(loanOps, { ordered: false });
    if (bankDeltas.size > 0) {
      const bankIds = [...bankDeltas.keys()].map((id) => new ObjectId(id));
      const banks = await corporationsCollection(tx)
        .find({ _id: { $in: bankIds } }, { projection: { "bankCharter.totalLoans": 1 } })
        .toArray();
      const bankOps: AnyBulkWriteOperation<Corporation>[] = [];
      for (const bank of banks) {
        const delta = bankDeltas.get(bank._id.toHexString()) ?? 0;
        if (delta === 0) continue;
        const current =
          typeof bank.bankCharter?.totalLoans === "number" &&
          Number.isFinite(bank.bankCharter.totalLoans)
            ? bank.bankCharter.totalLoans
            : 0;
        bankOps.push({
          updateOne: {
            filter: { _id: bank._id },
            update: { $set: { "bankCharter.totalLoans": Math.max(0, current + delta) } },
          },
        });
      }
      if (bankOps.length > 0)
        await corporationsCollection(tx).bulkWrite(bankOps, { ordered: false });
    }
    const nextState: CorporateWorkoutState = {
      ...prior,
      stage: "restructuring",
      lastReviewedTurn: turn,
      lastRestructureTurn: turn,
      restructuringCount: prior.restructuringCount + 1,
      recoveryStartedTurn: turn,
      cleanTurns: 0,
      cumulativeLegalForgivenessAnchor:
        prior.cumulativeLegalForgivenessAnchor + plan.legalForgivenessAnchor,
      cumulativeAccountingWriteOffAnchor:
        prior.cumulativeAccountingWriteOffAnchor + plan.bankAccountingWriteOffAnchor,
      plan,
      history: appendWorkoutEvent(prior.history, {
        turn,
        event: "restructured",
        note: `Creditors accepted a ${plan.haircutPercent.toFixed(2)} percent haircut over supplier and bank claims.`,
        legalForgivenessAnchor: plan.legalForgivenessAnchor,
        accountingWriteOffAnchor: plan.bankAccountingWriteOffAnchor,
      }),
    };
    const update: Record<string, unknown> = {
      $set: {
        corporateWorkout: nextState,
        "producerPayables.claims": nextClaims,
      },
      $unset: { nppInsolventSinceTurn: "" },
    };
    if (corp.producerPayables) {
      (update.$set as Record<string, unknown>)["producerPayables.worldEpoch"] =
        corp.producerPayables.worldEpoch;
      (update.$set as Record<string, unknown>)["producerPayables.turn"] =
        corp.producerPayables.turn;
    } else {
      delete (update.$set as Record<string, unknown>)["producerPayables.claims"];
    }
    const write = await corporationsCollection<Corporation>(tx).updateOne(
      { _id: corp._id, "corporateWorkout.lastRestructureTurn": { $ne: turn } },
      update
    );
    if (write.matchedCount !== 1)
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason: "The company changed during restructuring.",
      };
    const result: CorporateWorkoutActionResult = {
      ok: true,
      corporationId: corporationId.toString(),
      stage: nextState.stage,
      legalForgivenessAnchor: plan.legalForgivenessAnchor,
      accountingWriteOffAnchor: plan.bankAccountingWriteOffAnchor,
      recoveredAnchor: 0,
      plan,
    };
    if (options.source === "api") {
      await afterCommit(tx, () => {
        recordAudit({
          source: "api",
          action: "corp.workout_restructure",
          category: "corp",
          subject: { type: "corporation", id: corp._id, name: corp.name },
          amount: plan.legalForgivenessAnchor,
          outcome: "ok",
          turn,
          meta: {
            planId: plan.planId,
            haircutPercent: plan.haircutPercent,
            legalForgivenessAnchor: plan.legalForgivenessAnchor,
            bankAccountingWriteOffAnchor: plan.bankAccountingWriteOffAnchor,
            claims: plan.claims.length,
          },
        });
      });
    }
    if (corp.userId) {
      const notification: NotificationInput = {
        userId: corp.userId,
        type: "corp_restructured",
        title: `${corp.name} restructured its debts`,
        message: `${corp.name} reached a creditor workout with a ${plan.haircutPercent.toFixed(2)} percent haircut. Supplier payables and bank loans were rescheduled, and ${plan.bankAccountingWriteOffAnchor > 0 ? "banks wrote down part of their loans" : "the remaining claims stay on their original books"}.`,
        metadata: {
          corporationId: corp._id.toString(),
          planId: plan.planId,
          recipientCharacterId: corp.ceoId?.toString(),
        },
      };
      await afterCommit(tx, () => createNotifications([notification]));
    }
    return result;
  });
}

/**
 * Enforcement liquidation: pays available cash pro rata to supplier and bank
 * claims, records legal forgiveness of the unpaid balance, then uses the
 * existing native dissolution path to transfer or close sectors.
 */
export async function liquidateCorporation(
  db: Db,
  corporationId: ObjectId,
  turn: number,
  options: { source: "turn" | "api"; actorCharacterId?: string } = { source: "turn" }
): Promise<CorporateWorkoutActionResult> {
  return withSessionDb(db, async (tx) => {
    const corp = await loadWorkoutCorp(tx, corporationId);
    if (!corp)
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason: "Corporation not found",
      };
    if (
      corp.corporateWorkout?.stage === "liquidating" &&
      corp.corporateWorkout.lastReviewedTurn === turn &&
      options.source === "turn"
    ) {
      // Already reviewed; liquidation is evaluated below if it was requested.
    }
    const contexts = await loadContexts(tx, [corp], turn);
    const ctx = contexts.get(corp._id.toHexString());
    if (!ctx)
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason: "Distress data is unavailable.",
      };
    if (ctx.assessment.stage !== "liquidating" && !ctx.assessment.canPlayerLiquidate)
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason: "The company is not eligible for liquidation.",
      };
    if (ctx.bonds.length > 0)
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason:
          "Resolve outstanding bonds through the bond default process before enforcement liquidation.",
      };
    if (ctx.operatingArrearsAnchor > 0.000001 || ctx.taxArrearsAnchor > 0.000001)
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason: "Wage, operating and tax arrears must be settled before enforcement liquidation.",
      };
    const block = dissolveClaimBlockForLiquidation({
      ...corp,
      producerPayables: {
        ...(corp.producerPayables ?? { worldEpoch: "", turn: 0, claims: [] }),
        claims: [],
      },
    });
    if (block) return { ok: false, corporationId: corporationId.toString(), reason: block };

    const legacyClaims = corp.producerPayables?.claims ?? [];
    const totalSupplier = legacyClaims.reduce((sum, claim) => sum + Math.max(0, claim.amount), 0);
    const totalBank = ctx.loans.reduce(
      (sum, loan) => sum + loan.outstanding / loanRateFor(loan.currency, ctx.fxByCurrency),
      0
    );
    const totalClaims = totalSupplier + totalBank;
    const poolAnchor = Math.min(Math.max(0, ctx.cashAnchor), totalClaims);
    const distribution = liquidationDistribution(poolAnchor, [
      ...legacyClaims.map((claim) => ({ key: `supplier:${claim.id}`, amountAnchor: claim.amount })),
      ...ctx.loans.map((loan) => ({
        key: `bank:${loan._id.toHexString()}`,
        amountAnchor: loan.outstanding / loanRateFor(loan.currency, ctx.fxByCurrency),
      })),
    ]);
    const corpFx = ctx.localPerAnchor;
    const poolLocal = poolAnchor * corpFx;
    const newLiquid = Math.max(0, (corp.liquidCapital ?? 0) - poolLocal);
    const loanOps: AnyBulkWriteOperation<BankLoan>[] = [];
    const bankCashDeltas = new Map<string, number>();
    let totalPaidAnchor = 0;
    let totalForgivenAnchor = 0;
    for (const loan of ctx.loans) {
      const entry = distribution.get(`bank:${loan._id.toHexString()}`);
      if (!entry) continue;
      const rate = loanRateFor(loan.currency, ctx.fxByCurrency);
      const paidLocal = entry.paidAnchor * rate;
      const forgivenLocal = entry.forgivenAnchor * rate;
      totalPaidAnchor += entry.paidAnchor;
      totalForgivenAnchor += entry.forgivenAnchor;
      loanOps.push({
        updateOne: {
          filter: { _id: loan._id },
          update: {
            $set: {
              status: "repaid",
              outstanding: 0,
              workoutLiquidatedAtTurn: turn,
              workoutLegalForgivenessLocal:
                (loan.workoutLegalForgivenessLocal ?? 0) + forgivenLocal,
            },
          },
        },
      });
      const bankId = loan.bankCorporationId.toHexString();
      bankCashDeltas.set(bankId, (bankCashDeltas.get(bankId) ?? 0) + paidLocal);
    }
    if (loanOps.length > 0) await bankLoansCollection(tx).bulkWrite(loanOps, { ordered: false });

    const creditorOps: AnyBulkWriteOperation<Corporation>[] = [];
    const accountOps = new Map<string, number>();
    const corpCreditDeltas = new Map<string, number>();
    const paidSupplierClaims = legacyClaims
      .map((claim) => ({ claim, entry: distribution.get(`supplier:${claim.id}`) }))
      .filter(
        (
          row
        ): row is {
          claim: ProducerPayable;
          entry: { paidAnchor: number; forgivenAnchor: number };
        } => row.entry !== undefined && row.entry.paidAnchor > 0
      );
    const creditorIds = [...new Set(paidSupplierClaims.map((row) => row.claim.creditorAccountId))];
    const corporationCreditorIds = creditorIds
      .filter((id) => /^[a-f\d]{24}$/i.test(id))
      .map((id) => new ObjectId(id));
    const [creditorCorps, creditorWallets] = await Promise.all([
      corporationCreditorIds.length
        ? corporationsCollection(tx)
            .find(
              { _id: { $in: corporationCreditorIds } },
              { projection: { liquidCapital: 1, liquidCurrencyCode: 1, countryId: 1 } }
            )
            .toArray()
        : Promise.resolve([]),
      creditorIds.length
        ? producerEconomyAccountsCollection(tx)
            .find({ _id: { $in: creditorIds } }, { projection: { currency: 1 } })
            .toArray()
        : Promise.resolve([]),
    ]);
    const creditorCorpById = new Map(creditorCorps.map((row) => [row._id.toHexString(), row]));
    const creditorWalletById = new Map(creditorWallets.map((row) => [row._id, row]));
    for (const claim of legacyClaims) {
      const entry = distribution.get(`supplier:${claim.id}`);
      if (!entry) continue;
      totalPaidAnchor += entry.paidAnchor;
      totalForgivenAnchor += entry.forgivenAnchor;
      if (entry.paidAnchor <= 0) continue;
      const creditorCorp = creditorCorpById.get(claim.creditorAccountId);
      if (creditorCorp) {
        const fx = fxRateForCorpFromMap(creditorCorp, ctx.fxByCurrency);
        const local = anchorToCorpLiquidCapital(entry.paidAnchor, creditorCorp, fx);
        corpCreditDeltas.set(
          claim.creditorAccountId,
          (corpCreditDeltas.get(claim.creditorAccountId) ?? 0) + local
        );
        continue;
      }
      const wallet = creditorWalletById.get(claim.creditorAccountId);
      if (wallet) {
        const rate = loanRateFor(wallet.currency, ctx.fxByCurrency);
        accountOps.set(
          claim.creditorAccountId,
          (accountOps.get(claim.creditorAccountId) ?? 0) + entry.paidAnchor * rate
        );
      }
    }
    for (const [creditorId, local] of corpCreditDeltas) {
      if (!(local > 0)) continue;
      creditorOps.push({
        updateOne: {
          filter: { _id: new ObjectId(creditorId) },
          update: { $inc: { liquidCapital: local } },
        },
      });
    }
    if (creditorOps.length > 0)
      await corporationsCollection(tx).bulkWrite(
        creditorOps as AnyBulkWriteOperation<Corporation>[],
        { ordered: false }
      );
    if (accountOps.size > 0) {
      const ops = [...accountOps.entries()]
        .filter(([, amount]) => amount > 0)
        .map(([id, amount]) => ({
          updateOne: {
            filter: { _id: id },
            update: { $inc: { cash: amount } },
          },
        }));
      if (ops.length > 0)
        await producerEconomyAccountsCollection(tx).bulkWrite(ops, { ordered: false });
    }
    if (bankCashDeltas.size > 0) {
      const bankIds = [...bankCashDeltas.keys()].map((id) => new ObjectId(id));
      const banks = await corporationsCollection(tx)
        .find(
          { _id: { $in: bankIds } },
          { projection: { "bankCharter.cashReserves": 1, "bankCharter.totalLoans": 1 } }
        )
        .toArray();
      const bankOps: AnyBulkWriteOperation<Corporation>[] = [];
      for (const bank of banks) {
        const key = bank._id.toHexString();
        const paid = bankCashDeltas.get(key) ?? 0;
        const loansOfBank = ctx.loans.filter(
          (loan) => loan.bankCorporationId.toHexString() === key && loan.status !== "defaulted"
        );
        const loansToRemove = loansOfBank.reduce((sum, loan) => {
          const entry = distribution.get(`bank:${loan._id.toHexString()}`);
          if (!entry) return sum;
          const rate = loanRateFor(loan.currency, ctx.fxByCurrency);
          return sum + (entry.paidAnchor + entry.forgivenAnchor) * rate;
        }, 0);
        const currentReserves =
          typeof bank.bankCharter?.cashReserves === "number" ? bank.bankCharter.cashReserves : 0;
        const currentLoans =
          typeof bank.bankCharter?.totalLoans === "number" ? bank.bankCharter.totalLoans : 0;
        bankOps.push({
          updateOne: {
            filter: { _id: bank._id },
            update: {
              $set: {
                "bankCharter.cashReserves": currentReserves + paid,
                "bankCharter.totalLoans": Math.max(0, currentLoans - loansToRemove),
              },
            },
          },
        });
      }
      if (bankOps.length > 0)
        await corporationsCollection(tx).bulkWrite(bankOps, { ordered: false });
    }
    const prior = corp.corporateWorkout ?? defaultWorkoutState(turn);
    const nextState: CorporateWorkoutState = {
      ...prior,
      stage: "liquidating",
      lastReviewedTurn: turn,
      cleanTurns: 0,
      cumulativeLegalForgivenessAnchor:
        prior.cumulativeLegalForgivenessAnchor + totalForgivenAnchor,
      cumulativeRecoveredAnchor: prior.cumulativeRecoveredAnchor + totalPaidAnchor,
      history: appendWorkoutEvent(prior.history, {
        turn,
        event: "liquidated",
        note: "Enforcement liquidation paid available cash pro rata to supplier and bank claims and released the unpaid balance.",
        legalForgivenessAnchor: totalForgivenAnchor,
        recoveredAnchor: totalPaidAnchor,
      }),
    };
    delete nextState.plan;
    const update = await corporationsCollection<Corporation>(tx).updateOne(
      { _id: corp._id },
      {
        $set: {
          liquidCapital: newLiquid,
          "producerPayables.claims": [],
          corporateWorkout: nextState,
        },
      }
    );
    if (update.matchedCount !== 1)
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason: "The company changed during liquidation.",
      };
    const fresh = await corporationsCollection<Corporation>(tx).findOne({ _id: corp._id });
    if (!fresh)
      return {
        ok: false,
        corporationId: corporationId.toString(),
        reason: "Corporation disappeared during liquidation.",
      };
    await executeCorporationBondDefaultDissolution(tx, fresh, {
      requireDefaultedBonds: false,
      exitReason: ownerKindOf(corp) === "npp" ? "npp_insolvency" : "forced_liquidation",
      turn,
    });
    const result: CorporateWorkoutActionResult = {
      ok: true,
      corporationId: corporationId.toString(),
      stage: "liquidating",
      legalForgivenessAnchor: totalForgivenAnchor,
      recoveredAnchor: totalPaidAnchor,
      paidAnchor: totalPaidAnchor,
      exited: true,
    };
    await afterCommit(tx, () => {
      recordAudit({
        source: options.source === "api" ? "api" : "turn",
        action: "corp.workout_liquidate",
        category: "corp",
        subject: { type: "corporation", id: corp._id, name: corp.name },
        amount: totalPaidAnchor,
        outcome: "ok",
        turn,
        meta: {
          paidAnchor: totalPaidAnchor,
          legalForgivenessAnchor: totalForgivenAnchor,
          supplierClaims: legacyClaims.length,
          bankLoans: ctx.loans.length,
          actorCharacterId: options.actorCharacterId ?? null,
        },
      });
    });
    if (corp.userId) {
      await afterCommit(tx, () =>
        createNotifications([
          {
            userId: corp.userId!,
            type: "corp_liquidated",
            title: `${corp.name} was liquidated`,
            message: `${corp.name} entered enforcement liquidation. Available cash paid creditors pro rata, and the unpaid balance was legally released.`,
            metadata: {
              corporationId: corp._id.toString(),
              paidAnchor: totalPaidAnchor,
              legalForgivenessAnchor: totalForgivenAnchor,
            },
          },
        ])
      );
    }
    return result;
  });
}

/** Read model for the company workout card. */
export async function loadCorporateWorkoutView(db: Db, corporationId: ObjectId, turn: number) {
  const corp = await loadWorkoutCorp(db, corporationId);
  if (!corp) return null;
  const contexts = await loadContexts(db, [corp], turn);
  const ctx = contexts.get(corp._id.toHexString());
  if (!ctx) return null;
  return {
    corporationId: corp._id.toString(),
    name: corp.name,
    ownerKind: ownerKindOf(corp),
    assessment: {
      stage: ctx.assessment.stage,
      distressTurns: ctx.assessment.distressTurns,
      cleanTurns: ctx.assessment.cleanTurns,
      cashAnchor: ctx.assessment.cashAnchor,
      netWorthAnchor: ctx.assessment.netWorthAnchor,
      totalDebtAnchor: ctx.assessment.totalDebtAnchor,
      cashLocal: corp.liquidCapital ?? 0,
      currency: corp.liquidCurrencyCode ?? null,
      payablesAnchor: ctx.payablesAnchor,
      bankLoansAnchor: ctx.bankLoansAnchor,
      bondDebtAnchor: ctx.bondDebtAnchor,
      operatingArrearsAnchor: ctx.operatingArrearsAnchor,
      taxArrearsAnchor: ctx.taxArrearsAnchor,
      canRestructure: ctx.assessment.stage === "impaired" || ctx.assessment.canPlayerRestructure,
      canLiquidate: ctx.assessment.stage === "liquidating" || ctx.assessment.canPlayerLiquidate,
    },
    workout: corp.corporateWorkout ?? null,
    recoveryTurnsRequired: CORPORATE_WORKOUT_RULES.recoveryTurnsRequired,
  };
}
