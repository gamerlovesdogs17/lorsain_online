import { ObjectId, type Db } from "mongodb";
import type { AuthUser } from "@/lib/auth";
import type { Character } from "@/lib/db/types/character";
import { withSessionDb } from "@/lib/db/sessionDb";
import { getFiscalCalendarConfig } from "@/lib/countrySystems/fiscalCalendar";
import { activeSupplyGrant, fiscalPeriod, type SupplyState } from "@/lib/appropriations/rules";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { billsCollection } from "@/lib/db/repositories/bills";
import { producerEconomyAccountsCollection } from "@/lib/db/repositories/producerEconomyAccounts";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { proposeNationalBill } from "@/lib/legislature/commands/proposeNationalBill";
import { assertTerenaDevelopmentFiscalTarget } from "./developmentFiscalTarget";
import { spendTerenaAppropriation } from "./fiscalSettlement";
import {
  TERENA_PRIMARY_APPROPRIATIONS,
  type TerenaCashLaw,
  type TerenaSpendingPurpose,
} from "./rules/fiscalAuthority";
import {
  TERENA_PURPOSE_LABELS,
  summarizeTerenaBudget,
  terenaBudgetMeasureProblem,
  terenaBudgetMeasureSummary,
  terenaBudgetMeasureTitle,
  terenaProcurementFundingProblem,
  type TerenaBudgetLineChange,
  type TerenaBudgetMeasureKind,
  type TerenaBudgetSummary,
  type TerenaProcurementOrder,
} from "./rules/budgetGovernance";
import { resolveTerenaBudgetRoles, terenaBudgetProposerCheck } from "./budgetProposalAuthority";

export interface TerenaBudgetGovernanceResult {
  status: number;
  body: Record<string, unknown>;
}

export interface TerenaBudgetViewer {
  characterId: string;
  name: string;
}

function fail(status: number, error: string): TerenaBudgetGovernanceResult {
  return { status, body: { error } };
}

function iso(value: unknown): string | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  if (typeof value === "string" && value) return value;
  return null;
}

function obligationsForSummary(supply: SupplyState | undefined) {
  return supply?.terenaUnpaidObligations ?? [];
}

function summaryForSupply(
  supply: SupplyState | undefined,
  law: TerenaCashLaw | undefined,
  periodStart: number
): TerenaBudgetSummary {
  return summarizeTerenaBudget({
    periodStart,
    law,
    spentByPurpose: supply?.cashSpentByPeriod?.[periodStart] ?? {},
    obligations: obligationsForSummary(supply),
    procurements: supply?.terenaProcurements ?? [],
  });
}

function activeLawForTurn(
  supply: SupplyState | undefined,
  turn: number
): TerenaCashLaw | undefined {
  const grant = activeSupplyGrant(supply, turn);
  return supply?.terenaCashLaws?.find((row) => row.billId === grant?.billId);
}

export async function loadTerenaBudgetGovernance(
  db: Db,
  viewer: TerenaBudgetViewer | null
): Promise<Record<string, unknown> | null> {
  const [clock, budget] = await Promise.all([
    gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { currentTurn: 1, preset: 1, worldEpochId: 1 } }
    ),
    federalBudgetCollection(db).findOne(
      { _id: "TER", countryId: "TER" },
      { projection: { treasuryCashLocal: 1, legislativeSupply: 1 } }
    ),
  ]);
  if (!clock || clock.preset !== "2028-default" || !budget) return null;
  const turn = clock.currentTurn ?? 1;
  const fiscalStart = getFiscalCalendarConfig("TER").startTurnInYear;
  const { periodStart, nextPeriodStart } = fiscalPeriod(turn, fiscalStart);
  const supply = budget.legislativeSupply;
  const law = activeLawForTurn(supply, turn);
  const summary = summaryForSupply(supply, law, periodStart);
  const roles = await resolveTerenaBudgetRoles(db, viewer?.characterId);
  const [bills, buyerAccounts] = await Promise.all([
    billsCollection(db)
      .find(
        {
          countryId: "TER",
          category: "appropriations",
          "supplyPlan.terenaCashPolicy": "TER-DEV-FISCAL-1",
        },
        {
          projection: {
            title: 1,
            summary: 1,
            status: 1,
            supplyPlan: 1,
            sponsorName: 1,
            votesFor: 1,
            votesAgainst: 1,
            votesAbstain: 1,
            proposedAt: 1,
            createdAt: 1,
            floorLeadershipGate: 1,
          },
        }
      )
      .sort({ proposedAt: -1, _id: -1 })
      .limit(12)
      .toArray(),
    clock.worldEpochId
      ? producerEconomyAccountsCollection(db)
          .find(
            {
              worldEpoch: clock.worldEpochId,
              countryId: "TER",
              currency: "TRN",
              kind: "publicBuyer",
            },
            { projection: { _id: 1, stateId: 1, cash: 1 } }
          )
          .limit(24)
          .toArray()
      : Promise.resolve([]),
  ]);
  const obligations = (supply?.terenaUnpaidObligations ?? [])
    .filter((row) => row.status === "outstanding" && row.periodStart === periodStart)
    .map((row) => ({
      obligationId: row.obligationId ?? null,
      turn: row.turn,
      amount: row.amount,
      shortfall: row.shortfall ?? 0,
      source: row.source ?? "recurring_primary",
      purpose: row.purpose ?? null,
      purposeLabels: row.purpose
        ? [TERENA_PURPOSE_LABELS[row.purpose]]
        : Object.entries(row.purposes ?? {})
            .filter(([, amount]) => (amount ?? 0) > 0)
            .map(([purpose]) =>
              purpose in TERENA_PURPOSE_LABELS
                ? TERENA_PURPOSE_LABELS[purpose as TerenaSpendingPurpose]
                : purpose
            ),
    }));
  const procurements = [...(supply?.terenaProcurements ?? [])]
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, 40)
    .map((order) => ({
      ...order,
      purposeLabel: TERENA_PURPOSE_LABELS[order.purpose],
    }));
  return {
    turn,
    periodStart,
    nextPeriodStart,
    treasuryCashLocal: budget.treasuryCashLocal ?? 0,
    activeLaw: law
      ? {
          billId: law.billId,
          kind: law.kind,
          periodStart: law.periodStart,
          effectiveTurn: law.effectiveTurn,
          through: law.through,
          lines: law.lines.map((line) => ({
            purpose: line.programId,
            label:
              line.programId in TERENA_PURPOSE_LABELS
                ? TERENA_PURPOSE_LABELS[line.programId as TerenaSpendingPurpose]
                : line.programId,
            percent: line.percent,
          })),
        }
      : null,
    rows: summary.rows,
    totals: summary.totals,
    obligations,
    procurements,
    proposals: bills.map((bill) => ({
      billId: bill._id.toString(),
      title: bill.title,
      summary: bill.summary,
      status: bill.status,
      awaitingSpeaker: bill.status === "proposed" && bill.floorLeadershipGate === true,
      periodStart: bill.supplyPlan?.periodStart ?? null,
      sponsorName: bill.sponsorName ?? "Unknown sponsor",
      votesFor: bill.votesFor ?? 0,
      votesAgainst: bill.votesAgainst ?? 0,
      votesAbstain: bill.votesAbstain ?? 0,
      lines: (bill.supplyPlan?.lines ?? []).map((line) => ({
        purpose: line.programId,
        label:
          line.programId in TERENA_PURPOSE_LABELS
            ? TERENA_PURPOSE_LABELS[line.programId as TerenaSpendingPurpose]
            : line.programId,
        percent: line.percent,
      })),
      proposedAt: iso(bill.proposedAt ?? bill.createdAt),
      href: `/congress/bills/${bill._id.toString()}`,
    })),
    counterparties: buyerAccounts.map((account, index) => ({
      accountId: account._id,
      label: account.stateId
        ? `Public buyer account, ${account.stateId}`
        : `Public buyer account ${index + 1}`,
      cashLocal: account.cash ?? 0,
    })),
    viewer: {
      authenticated: Boolean(viewer),
      name: viewer?.name ?? null,
      isPresident: roles.isPresident,
      isFinanceMinister: roles.isFinanceMinister,
      isAssemblyMember: roles.isAssemblyMember,
      spendPurposes: roles.spendPurposes,
      billPurposes: roles.coveredPurposes,
      canFileMeasure: roles.coveredPurposes.length > 0,
      canSpend: roles.spendPurposes.length > 0,
    },
  };
}

export async function fileTerenaBudgetMeasure(
  db: Db,
  authUser: AuthUser,
  character: Character,
  input: {
    kind: TerenaBudgetMeasureKind;
    lines: TerenaBudgetLineChange[];
    confirmElectionRisk?: boolean;
  }
): Promise<TerenaBudgetGovernanceResult> {
  try {
    assertTerenaDevelopmentFiscalTarget(db);
  } catch (error) {
    return fail(403, error instanceof Error ? error.message : "Budget filing is unavailable.");
  }
  const [clock, budget] = await Promise.all([
    gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { currentTurn: 1, preset: 1 } }
    ),
    federalBudgetCollection(db).findOne(
      { _id: "TER", countryId: "TER" },
      { projection: { legislativeSupply: 1 } }
    ),
  ]);
  if (!clock || clock.preset !== "2028-default" || !budget)
    return fail(404, "The Terena budget is unavailable for this world.");
  const turn = clock.currentTurn ?? 1;
  const fiscalStart = getFiscalCalendarConfig("TER").startTurnInYear;
  const { periodStart, nextPeriodStart } = fiscalPeriod(turn, fiscalStart);
  const supply = budget.legislativeSupply;
  const law = activeLawForTurn(supply, turn);
  const roles = await resolveTerenaBudgetRoles(db, character._id);
  const permission = terenaBudgetProposerCheck(roles, input.lines);
  if (!permission.authorized)
    return fail(403, permission.reason ?? "You cannot file this budget measure.");
  const summary = summaryForSupply(supply, law, periodStart);
  const floorPercentByPurpose: Partial<Record<TerenaSpendingPurpose, number>> = {};
  for (const row of summary.rows) floorPercentByPurpose[row.purpose] = row.floorPercent;
  const targetPeriod = input.kind === "budget" ? nextPeriodStart : periodStart;
  const problem = terenaBudgetMeasureProblem({
    kind: input.kind,
    periodStart: targetPeriod,
    lines: input.lines,
    currentPeriodStart: periodStart,
    nextPeriodStart,
    currentLaw: law,
    floorPercentByPurpose,
  });
  if (problem) return fail(400, problem);
  const result = await proposeNationalBill(db, "TER", authUser, {
    title: terenaBudgetMeasureTitle(input.kind, input.lines),
    summary: terenaBudgetMeasureSummary(input.kind, targetPeriod, input.lines),
    chamber: "terAssembly",
    category: "appropriations",
    provisions: [],
    supplyPlan: {
      terenaCashPolicy: "TER-DEV-FISCAL-1",
      kind: "annual",
      periodStart: targetPeriod,
      lines: input.lines.map((line) => ({
        programId: line.purpose,
        percent: line.percent,
      })),
    },
    ...(input.confirmElectionRisk ? { confirmElectionRisk: true } : {}),
  });
  return { status: result.status, body: result.body as Record<string, unknown> };
}

async function responsibleMinistrySeat(
  db: Db,
  characterId: ObjectId,
  purpose: TerenaSpendingPurpose
): Promise<{ positionId: string } | null> {
  const [seat, actingPresident] = await Promise.all([
    cabinetMembersCollection(db).findOne(
      {
        countryId: "TER",
        characterId,
        positionId: { $in: [...TERENA_PRIMARY_APPROPRIATIONS[purpose].ministries] },
      },
      { projection: { positionId: 1 } }
    ),
    electedOfficialsCollection(db).findOne(
      { countryId: "TER", officeType: "president", isActing: true, characterId },
      { projection: { _id: 1 } }
    ),
  ]);
  if (!seat || actingPresident || typeof seat.positionId !== "string") return null;
  return { positionId: seat.positionId };
}

export async function authorizeTerenaProcurement(
  db: Db,
  character: Character,
  input: {
    purpose: TerenaSpendingPurpose;
    title: string;
    amount: number;
    counterparty: { kind: "background" } | { kind: "publicBuyer"; accountId: string };
  }
): Promise<TerenaBudgetGovernanceResult> {
  try {
    assertTerenaDevelopmentFiscalTarget(db);
  } catch (error) {
    return fail(403, error instanceof Error ? error.message : "Procurement is unavailable.");
  }
  return withSessionDb(db, async (tx) => {
    const [clock, budget] = await Promise.all([
      gameStateCollection(tx).findOne(
        { _id: "current" },
        { projection: { currentTurn: 1, preset: 1, worldEpochId: 1 } }
      ),
      federalBudgetCollection(tx).findOne(
        { _id: "TER", countryId: "TER" },
        { projection: { legislativeSupply: 1 } }
      ),
    ]);
    if (!clock || clock.preset !== "2028-default" || !clock.worldEpochId || !budget)
      return fail(404, "The Terena budget is unavailable for this world.");
    const turn = clock.currentTurn ?? 1;
    const supply = budget.legislativeSupply;
    const law = activeLawForTurn(supply, turn);
    if (!law || !supply) return fail(409, "No enacted appropriation is active for this period.");
    const seat = await responsibleMinistrySeat(tx, character._id, input.purpose);
    if (!seat)
      return fail(403, "Only the responsible minister can authorize procurement for this purpose.");
    let counterpartyName = "Background suppliers";
    let accountId: string | undefined;
    if (input.counterparty.kind === "publicBuyer") {
      const account = await producerEconomyAccountsCollection(tx).findOne(
        {
          _id: input.counterparty.accountId,
          worldEpoch: clock.worldEpochId,
          countryId: "TER",
          currency: "TRN",
          kind: "publicBuyer",
        },
        { projection: { _id: 1, stateId: 1 } }
      );
      if (!account) return fail(400, "Choose a valid public buyer account for this procurement.");
      accountId = account._id;
      counterpartyName = account.stateId
        ? `Public buyer account, ${account.stateId}`
        : "Public buyer account";
    }
    const summary = summaryForSupply(supply, law, law.periodStart);
    const problem = terenaProcurementFundingProblem({
      amount: input.amount,
      purpose: input.purpose,
      law,
      summary,
    });
    if (problem) return fail(400, problem);
    const orderId = new ObjectId().toHexString();
    const order: TerenaProcurementOrder = {
      orderId,
      periodStart: law.periodStart,
      purpose: input.purpose,
      title: input.title.trim(),
      amount: input.amount,
      counterparty:
        input.counterparty.kind === "publicBuyer"
          ? { kind: "publicBuyer", accountId: accountId!, name: counterpartyName }
          : { kind: "background", name: counterpartyName },
      status: "committed",
      authorizedByCharacterId: character._id.toString(),
      authorizedByName: character.name,
      authorizedPositionId: seat.positionId,
      authorizedTurn: turn,
      paymentOperationId: `procurement:${orderId}`,
      obligationId: `procurement-obligation:${orderId}`,
      createdAt: new Date().toISOString(),
    };
    const nextOrders = [...(supply.terenaProcurements ?? []), order];
    const written = await federalBudgetCollection(tx).updateOne(
      {
        _id: "TER",
        countryId: "TER",
        "legislativeSupply.revision": supply.revision,
      },
      {
        $set: {
          "legislativeSupply.terenaProcurements": nextOrders,
          "legislativeSupply.revision": supply.revision + 1,
        },
      }
    );
    if (written.matchedCount !== 1)
      return fail(409, "The budget changed concurrently. Please retry.");
    return {
      status: 201,
      body: {
        order: {
          ...order,
          purposeLabel: TERENA_PURPOSE_LABELS[order.purpose],
        },
      },
    };
  });
}

export async function payTerenaProcurement(
  db: Db,
  character: Character,
  input: { orderId: string }
): Promise<TerenaBudgetGovernanceResult> {
  try {
    assertTerenaDevelopmentFiscalTarget(db);
  } catch (error) {
    return fail(
      403,
      error instanceof Error ? error.message : "Procurement payment is unavailable."
    );
  }
  const [clock, budget] = await Promise.all([
    gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { currentTurn: 1, preset: 1 } }
    ),
    federalBudgetCollection(db).findOne(
      { _id: "TER", countryId: "TER" },
      { projection: { legislativeSupply: 1 } }
    ),
  ]);
  if (!clock || clock.preset !== "2028-default" || !budget)
    return fail(404, "The Terena budget is unavailable for this world.");
  const order = budget.legislativeSupply?.terenaProcurements?.find(
    (row) => row.orderId === input.orderId
  );
  if (!order) return fail(404, "Procurement order was not found.");
  if (order.status !== "committed" && order.status !== "outstanding")
    return fail(409, "This procurement order cannot be paid.");
  const seat = await responsibleMinistrySeat(db, character._id, order.purpose);
  if (!seat)
    return fail(403, "Only the responsible minister can authorize payment for this purpose.");
  if (order.counterparty.kind === "publicBuyer" && !order.counterparty.accountId)
    return fail(409, "This procurement order has no valid counterparty account.");
  try {
    const result = await spendTerenaAppropriation(db, {
      actorId: character._id.toString(),
      actorKind: "character",
      turn: clock.currentTurn ?? 1,
      operationId: order.paymentOperationId,
      purpose: order.purpose,
      positionId: seat.positionId,
      amount: order.amount,
      essential: true,
      newProject: false,
      recipient:
        order.counterparty.kind === "publicBuyer"
          ? { kind: "publicBuyer", accountId: order.counterparty.accountId! }
          : { kind: "background" },
      procurement: { orderId: order.orderId },
    });
    if (result.status === "outstanding")
      return {
        status: 200,
        body: {
          orderId: order.orderId,
          paymentStatus: "outstanding",
          message:
            "Delivery is recorded. Treasury cash is insufficient, so the payment remains an outstanding obligation.",
        },
      };
    return {
      status: 200,
      body: {
        orderId: order.orderId,
        paymentStatus: "paid",
        settlementStatus: result.status,
        amount: result.amount,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Procurement payment failed.";
    if (message.includes("authority") || message.includes("ministry")) return fail(403, message);
    return fail(409, message);
  }
}

export async function cancelTerenaProcurement(
  db: Db,
  character: Character,
  input: { orderId: string }
): Promise<TerenaBudgetGovernanceResult> {
  try {
    assertTerenaDevelopmentFiscalTarget(db);
  } catch (error) {
    return fail(403, error instanceof Error ? error.message : "Procurement is unavailable.");
  }
  return withSessionDb(db, async (tx) => {
    const [clock, budget] = await Promise.all([
      gameStateCollection(tx).findOne(
        { _id: "current" },
        { projection: { currentTurn: 1, preset: 1 } }
      ),
      federalBudgetCollection(tx).findOne(
        { _id: "TER", countryId: "TER" },
        { projection: { legislativeSupply: 1 } }
      ),
    ]);
    if (!clock || clock.preset !== "2028-default" || !budget)
      return fail(404, "The Terena budget is unavailable for this world.");
    const supply = budget.legislativeSupply;
    const order = supply?.terenaProcurements?.find((row) => row.orderId === input.orderId);
    if (!order) return fail(404, "Procurement order was not found.");
    if (order.status !== "committed") return fail(409, "Only an open commitment can be cancelled.");
    const seat = await responsibleMinistrySeat(tx, character._id, order.purpose);
    if (!seat)
      return fail(403, "Only the responsible minister can cancel procurement for this purpose.");
    const nextOrders = (supply!.terenaProcurements ?? []).map((row) =>
      row.orderId === order.orderId ? { ...row, status: "cancelled" as const } : row
    );
    const written = await federalBudgetCollection(tx).updateOne(
      {
        _id: "TER",
        countryId: "TER",
        "legislativeSupply.revision": supply!.revision,
      },
      {
        $set: {
          "legislativeSupply.terenaProcurements": nextOrders,
          "legislativeSupply.revision": supply!.revision + 1,
        },
      }
    );
    if (written.matchedCount !== 1)
      return fail(409, "The budget changed concurrently. Please retry.");
    return { status: 200, body: { orderId: order.orderId, status: "cancelled" } };
  });
}
