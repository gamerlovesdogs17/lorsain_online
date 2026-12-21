/**
 * Native sovereign payment-distress host.
 *
 * Runs after the bond phase has attempted coupon and maturity settlement.
 * Unpaid due principal or open coupon claims are recorded as a lawful adverse
 * state, then handed to the existing sovereign crisis decision and Assembly
 * ratification path. Nothing here forgives debt, invents cash, or suppresses
 * unrelated turns.
 */

import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import type { CountryId } from "@/lib/constants/countries";
import type { Bond } from "@/lib/db/types/bond";
import type {
  FederalBudget,
  SovereignPaymentDistressRecord,
  SovereignResolutionChoice,
} from "@/lib/db/types/budget";
import type { SovereignCouponClaimRecord } from "@/lib/banking/sovereignCouponPrefetch";
import { getNationalBudgetId } from "@/lib/bonds/sovereign";
import { sovereignBondOutstanding, sovereignDebtTerms } from "@/lib/bonds/sovereignPrincipal";
import { withTurnValueSettlement } from "@/lib/turn/withTurnValueSettlement";
import { afterCommit } from "@/lib/db/sessionDb";
import { deferAfterTurn } from "@/lib/turn/deferredTurnWork";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import { sovereignCouponClaimsCollection } from "@/lib/db/repositories/sovereignCouponClaims";
import { sovereignCrisisDecisionsCollection } from "@/lib/db/repositories/sovereignCrisisDecisions";
import { getImfCorporation } from "@/lib/imf/resolveImfCorporation";
import { EXECUTIVE_DECISION_HOURS, EXECUTIVE_DECISION_TURNS } from "./constants";
import {
  adjustedInvestorConfidenceForPaymentDistress,
  assessSovereignPaymentDistress,
  buildPaymentDistressRecovery,
  paymentDistressCreditRating,
} from "./rules/paymentDistress";
import { logger } from "@/lib/observability/logger";
import { insertSovereignCrisisDecision } from "./crisisDetection";
import { npcExecutiveAutoPropose } from "./npc/npcExecutiveAutoPropose";
import { emitPaymentDefaultCuredNews, emitPaymentDefaultNews } from "./crisisNews";

const MS_PER_HOUR = 60 * 60 * 1000;

export interface PaymentDistressTurnReport {
  countriesChecked: number;
  defaultsRecorded: string[];
  arrearsRecorded: string[];
  cured: string[];
  crisisDecisionsOpened: string[];
}

type DueBond = Pick<
  Bond,
  | "_id"
  | "countryId"
  | "currencyCode"
  | "totalIssued"
  | "restructureHaircutPercent"
  | "maturityTurn"
  | "sovereignMaturityClaim"
  | "sovereignPaymentDefault"
>;

function recordStatusActive(status: SovereignPaymentDistressRecord["status"] | undefined): boolean {
  return status === "default" || status === "arrears";
}

export async function processSovereignPaymentDistress(
  db: Db,
  currentTurn: number,
  realtimeMs: number
): Promise<PaymentDistressTurnReport> {
  return withTurnValueSettlement(db, "sovereign-payment-distress", currentTurn, (tx) =>
    processSovereignPaymentDistressInTransaction(tx, currentTurn, realtimeMs)
  );
}

async function processSovereignPaymentDistressInTransaction(
  db: Db,
  currentTurn: number,
  realtimeMs: number
): Promise<PaymentDistressTurnReport> {
  const report: PaymentDistressTurnReport = {
    countriesChecked: 0,
    defaultsRecorded: [],
    arrearsRecorded: [],
    cured: [],
    crisisDecisionsOpened: [],
  };

  const [dueBonds, openCoupons] = await Promise.all([
    bondsCollection<DueBond>(db)
      .find(
        {
          issuerType: "sovereign",
          matured: { $ne: true },
          defaulted: { $ne: true },
          maturityTurn: { $lte: currentTurn },
        },
        {
          projection: {
            _id: 1,
            countryId: 1,
            currencyCode: 1,
            totalIssued: 1,
            restructureHaircutPercent: 1,
            maturityTurn: 1,
            sovereignMaturityClaim: 1,
            sovereignPaymentDefault: 1,
          },
        }
      )
      .toArray(),
    sovereignCouponClaimsCollection<SovereignCouponClaimRecord>(db)
      .find(
        {
          settledTurn: { $exists: false },
          "claim.dueTurn": { $lte: currentTurn },
        },
        { projection: { _id: 1, claim: 1 } }
      )
      .toArray(),
  ]);

  const couponsByCountry = new Map<string, SovereignCouponClaimRecord[]>();
  for (const coupon of openCoupons) {
    const country = coupon.claim.countryId;
    const rows = couponsByCountry.get(country) ?? [];
    rows.push(coupon);
    couponsByCountry.set(country, rows);
  }
  const bondsByCountry = new Map<string, DueBond[]>();
  for (const bond of dueBonds) {
    if (!bond.countryId) continue;
    const rows = bondsByCountry.get(bond.countryId) ?? [];
    rows.push(bond);
    bondsByCountry.set(bond.countryId, rows);
  }

  const dueCountries = [...new Set([...bondsByCountry.keys(), ...couponsByCountry.keys()])];
  const budgets = await federalBudgetCollection(db)
    .find({
      $or: [
        { _id: { $in: dueCountries.map((country) => getNationalBudgetId(country as CountryId)) } },
        { "sovereignPaymentDistress.status": { $in: ["default", "arrears"] } },
        { "sovereignPaymentDistress.recovery.untilTurn": { $lt: currentTurn } },
      ],
    })
    .toArray();
  const budgetByCountry = new Map(
    budgets.map((budget) => [String(budget.countryId ?? budget._id), budget])
  );
  // A country with an active recorded distress ledger must be re-checked even
  // when its last due instrument settled, so a cure can clear the crisis.
  const countries = [...new Set([...dueCountries, ...budgetByCountry.keys()])];
  report.countriesChecked = countries.length;
  if (countries.length === 0) return report;

  const [openDecisions, activeMarkedBonds] = await Promise.all([
    sovereignCrisisDecisionsCollection(db)
      .find(
        {
          countryCode: { $in: countries as CountryId[] },
          state: { $in: ["open", "executiveProposed"] },
        },
        { projection: { _id: 1, countryCode: 1, state: 1 } }
      )
      .toArray(),
    bondsCollection(db)
      .find(
        { issuerType: "sovereign", "sovereignPaymentDefault.status": "active" },
        { projection: { _id: 1, countryId: 1 } }
      )
      .toArray(),
  ]);
  const openDecisionByCountry = new Map<
    string,
    { _id: ObjectId; state: "open" | "executiveProposed" | string }
  >();
  for (const decision of openDecisions) {
    const code = String(decision.countryCode);
    if (!openDecisionByCountry.has(code)) {
      openDecisionByCountry.set(code, { _id: decision._id, state: decision.state });
    }
  }
  const activeMarkIdsByCountry = new Map<string, ObjectId[]>();
  for (const bond of activeMarkedBonds) {
    if (!bond.countryId) continue;
    const rows = activeMarkIdsByCountry.get(bond.countryId) ?? [];
    rows.push(bond._id);
    activeMarkIdsByCountry.set(bond.countryId, rows);
  }

  const imfCorp = await getImfCorporation(db);
  const availableChoices: SovereignResolutionChoice[] = [
    ...(imfCorp ? (["bailout"] as const) : []),
    "restructure",
    "monetize",
    "repudiate",
  ];

  const budgetOps: AnyBulkWriteOperation<FederalBudget>[] = [];
  const bondOps: AnyBulkWriteOperation<Bond>[] = [];
  const bondRepaidIds = new Set<string>();
  const cureCountries: string[] = [];
  const expireDecisionCountries: string[] = [];
  const proposalsToRetry: Array<{ country: CountryId; decisionId: ObjectId }> = [];
  const crisesToOpen: Array<{ country: CountryId }> = [];
  const newsToEmit: Array<{
    country: string;
    principal: number;
    interest: number;
    partial: number;
    currencyCode: string | null;
    severity: "default" | "arrears";
  }> = [];
  const now = new Date(realtimeMs);

  for (const country of countries) {
    const budget = budgetByCountry.get(country);
    if (!budget) continue;
    const countryBonds = bondsByCountry.get(country) ?? [];
    const countryCoupons = couponsByCountry.get(country) ?? [];

    const assessment = assessSovereignPaymentDistress({
      principal: countryBonds.map((bond) => {
        const claim = bond.sovereignMaturityClaim;
        return {
          bondId: bond._id.toHexString(),
          dueTurn: claim?.dueTurn ?? bond.maturityTurn,
          faceDueLocal: sovereignBondOutstanding({
            issuerType: "sovereign",
            matured: false,
            defaulted: false,
            totalIssued: bond.totalIssued,
            restructureHaircutPercent: bond.restructureHaircutPercent ?? null,
          }),
          escrowLocal: claim?.escrowLocal ?? 0,
        };
      }),
      interest: countryCoupons.map((coupon) => ({
        claimId: coupon.claim.id,
        dueTurn: coupon.claim.dueTurn,
        amountDueLocal: coupon.claim.amountLocal,
      })),
    });

    const existing = budget.sovereignPaymentDistress ?? null;
    if (assessment.status === "current") {
      if (existing && recordStatusActive(existing.status)) {
        const { history, recovery } = buildPaymentDistressRecovery({
          priorHistory: existing.history,
          kind: existing.status === "default" ? "default" : "arrears",
          declaredTurn: existing.declaredTurn,
          resolvedTurn: currentTurn,
          peakUnpaidLocal: existing.totalUnpaidLocal,
        });
        const curedRecord: SovereignPaymentDistressRecord = {
          ...existing,
          status: "repaid",
          updatedTurn: currentTurn,
          resolvedTurn: currentTurn,
          unpaidPrincipalLocal: 0,
          unpaidInterestLocal: 0,
          totalUnpaidLocal: 0,
          history,
          recovery,
        };
        const curedTerms = budget.debt
          ? sovereignDebtTerms(
              budget.debt.principal,
              {
                gdp: budget.gdp ?? 0,
                gdpSmoothed: budget.gdpSmoothed,
                investorConfidence: budget.investorConfidence,
                imfBailoutActive: budget.imfSovereignBailoutActive,
                sovereignRiskAnchor: budget.sovereignRiskAnchor,
                sovereignCrisisState: "normal",
                crisisChoice: null,
                lastDefaultTurn: null,
                sovereignPaymentDistress: curedRecord,
              },
              currentTurn
            )
          : null;
        const crisisActive =
          budget.sovereignCrisisState === "crisisPending" ||
          budget.sovereignCrisisState === "crisisResolving";
        const set: Record<string, unknown> = {
          sovereignPaymentDistress: curedRecord,
          ...(curedTerms
            ? {
                "debt.interestRate": curedTerms.interestRate,
                creditRating: curedTerms.creditRating,
              }
            : {}),
          updatedAt: now,
        };
        if (crisisActive) {
          set.sovereignCrisisState = "normal";
          set.crisisAutoActionAt = null;
          set.crisisFiredAt = null;
          expireDecisionCountries.push(country);
        }
        budgetOps.push({ updateOne: { filter: { _id: budget._id }, update: { $set: set } } });
        for (const id of activeMarkIdsByCountry.get(country) ?? []) {
          bondRepaidIds.add(id.toHexString());
        }
        cureCountries.push(country);
        report.cured.push(country);
      } else if (existing?.recovery && existing.recovery.untilTurn < currentTurn) {
        const cleared: SovereignPaymentDistressRecord = {
          ...existing,
          updatedTurn: currentTurn,
          recovery: null,
        };
        const terms = budget.debt
          ? sovereignDebtTerms(
              budget.debt.principal,
              {
                gdp: budget.gdp ?? 0,
                gdpSmoothed: budget.gdpSmoothed,
                investorConfidence: budget.investorConfidence,
                imfBailoutActive: budget.imfSovereignBailoutActive,
                sovereignRiskAnchor: budget.sovereignRiskAnchor,
                sovereignCrisisState: budget.sovereignCrisisState,
                crisisChoice: budget.crisisChoice,
                lastDefaultTurn: budget.lastDefaultTurn,
                sovereignPaymentDistress: cleared,
              },
              currentTurn
            )
          : null;
        budgetOps.push({
          updateOne: {
            filter: { _id: budget._id },
            update: {
              $set: {
                sovereignPaymentDistress: cleared,
                ...(terms
                  ? {
                      "debt.interestRate": terms.interestRate,
                      creditRating: terms.creditRating,
                    }
                  : {}),
                updatedAt: now,
              },
            },
          },
        });
      }
      continue;
    }

    const declaredTurn =
      existing && recordStatusActive(existing.status) && existing.declaredTurn <= currentTurn
        ? existing.declaredTurn
        : currentTurn;
    const currencyCode =
      countryBonds.find((bond) => bond.currencyCode)?.currencyCode ?? budget.currencyCode ?? null;
    const record: SovereignPaymentDistressRecord = {
      status: assessment.status,
      declaredTurn,
      updatedTurn: currentTurn,
      currencyCode,
      items: assessment.items,
      unpaidPrincipalLocal: assessment.unpaidPrincipalLocal,
      unpaidInterestLocal: assessment.unpaidInterestLocal,
      totalUnpaidLocal: assessment.totalUnpaidLocal,
      partialRepaymentLocal: assessment.partialRepaymentLocal,
      resolvedTurn: null,
      resolution: null,
      ...(existing?.history?.length ? { history: existing.history } : {}),
    };

    const nextRating =
      assessment.status === "default"
        ? paymentDistressCreditRating("default")
        : budget.creditRating === "CCC"
          ? "CCC"
          : "BB";
    const investorConfidence = adjustedInvestorConfidenceForPaymentDistress(
      budget.investorConfidence,
      assessment.status
    );
    const update: Partial<FederalBudget> = {
      sovereignPaymentDistress: record,
      ...(nextRating ? { creditRating: nextRating } : {}),
      ...(investorConfidence !== undefined ? { investorConfidence } : {}),
      updatedAt: now,
    };

    const crisisActive =
      budget.sovereignCrisisState === "crisisPending" ||
      budget.sovereignCrisisState === "crisisResolving";
    const openDecision = openDecisionByCountry.get(country);
    let openedCrisis = false;
    if (!crisisActive && !openDecision) {
      update.sovereignCrisisState = "crisisPending";
      update.crisisFiredAt = { turn: currentTurn, realtimeMs };
      update.crisisAutoActionAt = {
        turn: currentTurn + EXECUTIVE_DECISION_TURNS,
        realtimeMs: realtimeMs + EXECUTIVE_DECISION_HOURS * MS_PER_HOUR,
      };
      openedCrisis = true;
      crisesToOpen.push({ country: country as CountryId });
    } else if (openDecision?.state === "open") {
      proposalsToRetry.push({ country: country as CountryId, decisionId: openDecision._id });
    }

    budgetOps.push({ updateOne: { filter: { _id: budget._id }, update: { $set: update } } });

    const principalItems = new Map(
      assessment.items
        .filter((item) => item.kind === "principal")
        .map((item) => [item.sourceId, item])
    );
    const defaultedBondIds = new Set<string>();
    for (const bond of countryBonds) {
      const bondId = bond._id.toHexString();
      const item = principalItems.get(bondId);
      if (!item) continue;
      defaultedBondIds.add(bondId);
      bondOps.push({
        updateOne: {
          filter: { _id: bond._id },
          update: {
            $set: {
              sovereignPaymentDefault: {
                declaredTurn:
                  bond.sovereignPaymentDefault?.declaredTurn &&
                  bond.sovereignPaymentDefault.declaredTurn <= currentTurn
                    ? bond.sovereignPaymentDefault.declaredTurn
                    : declaredTurn,
                updatedTurn: currentTurn,
                unpaidLocal: item.unpaidLocal,
                status: "active",
                resolvedTurn: null,
              },
              updatedAt: now,
            },
          },
        },
      });
    }
    if (existing) {
      for (const id of activeMarkIdsByCountry.get(country) ?? []) {
        if (!defaultedBondIds.has(id.toHexString())) bondRepaidIds.add(id.toHexString());
      }
    }

    if (openedCrisis) {
      // The decision is inserted after the bulk writes so the NPC proposal
      // reads the committed crisisPending budget state.
    }
    if (assessment.status === "default") report.defaultsRecorded.push(country);
    else report.arrearsRecorded.push(country);

    const previousItemIds = new Set(
      (existing?.items ?? []).map((item) => `${item.kind}:${item.sourceId}`)
    );
    const hasNewUnpaidItem = assessment.items.some(
      (item) => !previousItemIds.has(`${item.kind}:${item.sourceId}`)
    );
    const shouldAnnounce =
      !existing ||
      !recordStatusActive(existing.status) ||
      existing.status !== assessment.status ||
      hasNewUnpaidItem;
    if (shouldAnnounce)
      newsToEmit.push({
        country,
        principal: assessment.unpaidPrincipalLocal,
        interest: assessment.unpaidInterestLocal,
        partial: assessment.partialRepaymentLocal,
        currencyCode,
        severity: assessment.status,
      });
  }

  if (budgetOps.length) await federalBudgetCollection(db).bulkWrite(budgetOps);
  if (bondOps.length) await bondsCollection(db).bulkWrite(bondOps);
  if (bondRepaidIds.size > 0) {
    await bondsCollection(db).updateMany(
      { _id: { $in: [...bondRepaidIds].map((id) => new ObjectId(id)) } },
      {
        $set: {
          "sovereignPaymentDefault.status": "repaid",
          "sovereignPaymentDefault.resolvedTurn": currentTurn,
          "sovereignPaymentDefault.updatedTurn": currentTurn,
        },
      }
    );
  }
  if (expireDecisionCountries.length) {
    await sovereignCrisisDecisionsCollection(db).updateMany(
      {
        countryCode: { $in: expireDecisionCountries as CountryId[] },
        state: { $in: ["open", "executiveProposed"] },
      },
      {
        $set: {
          state: "expired",
          resolvedAt: now,
          resolvedReason: "Payment default cured before resolution",
        },
      }
    );
  }

  for (const { country } of crisesToOpen) {
    const decision = await insertSovereignCrisisDecision(db, country, currentTurn, realtimeMs);
    report.crisisDecisionsOpened.push(country);
    try {
      await npcExecutiveAutoPropose(db, {
        countryCode: country,
        decisionId: decision._id,
        currentTurn,
        realtimeMs,
        availableChoices,
      });
    } catch (err) {
      logger.error("sovereignPaymentDistress", "NPC auto-proposal threw", err, {
        countryCode: country,
      });
    }
  }
  for (const proposal of proposalsToRetry) {
    try {
      await npcExecutiveAutoPropose(db, {
        countryCode: proposal.country,
        decisionId: proposal.decisionId,
        currentTurn,
        realtimeMs,
        availableChoices,
      });
    } catch (err) {
      logger.error("sovereignPaymentDistress", "NPC auto-proposal retry threw", err, {
        countryCode: proposal.country,
      });
    }
  }

  await afterCommit(db, async () => {
    for (const country of cureCountries) {
      deferAfterTurn("sovereignDefault.paymentCure", () =>
        emitPaymentDefaultCuredNews(country, currentTurn)
      );
    }
    for (const row of newsToEmit) {
      deferAfterTurn("sovereignDefault.paymentDefault", () =>
        emitPaymentDefaultNews(
          row.country,
          currentTurn,
          row.principal,
          row.interest,
          row.partial,
          row.currencyCode,
          row.severity
        )
      );
    }
  });

  return report;
}
