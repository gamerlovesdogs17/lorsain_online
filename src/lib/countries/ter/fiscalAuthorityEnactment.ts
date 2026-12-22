import { ObjectId, type Db } from "mongodb";
import { isDeepStrictEqual } from "node:util";
import { boundSession } from "@/lib/db/sessionDb";
import { billsCollection } from "@/lib/db/repositories/bills";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { assertTerenaDevelopmentFiscalTarget } from "./developmentFiscalTarget";
import type { SupplyPlan, SupplyState } from "@/lib/appropriations/rules";
import { terenaObligationByPurpose } from "./rules/budgetGovernance";
import {
  TERENA_PRIMARY_APPROPRIATIONS,
  terenaAnnualPurposeLimit,
  terenaCashPlanProblem,
  terenaCashActivationTurn,
  type TerenaCashLaw,
  type TerenaSpendingPurpose,
} from "./rules/fiscalAuthority";

/** Native assent/override owns the transaction; the budget envelope alone grants no authority. */
export async function attachTerenaCashAuthority(
  db: Db,
  scope: { countryId: string; stateId?: string },
  billId: string,
  plan: SupplyPlan,
  state: SupplyState,
  prior: SupplyState | undefined
) {
  assertTerenaDevelopmentFiscalTarget(db);
  const problem = terenaCashPlanProblem(plan);
  if (problem) throw new Error(problem);
  if (
    !boundSession(db) ||
    scope.countryId !== "TER" ||
    scope.stateId ||
    plan.kind === "omnibus" ||
    !ObjectId.isValid(billId)
  )
    throw new Error("Terena cash authority requires transactional native national enactment");
  const world = await gameStateCollection(db).findOne(
    { _id: "current" },
    {
      projection: {
        preset: 1,
        worldEpochId: 1,
        developmentInitialization: 1,
        isProcessing: 1,
        processingTargetTurn: 1,
        currentTurn: 1,
      },
    }
  );
  if (
    world?.preset !== "2028-default" ||
    !world.worldEpochId ||
    world.developmentInitialization?.version !== 1
  )
    throw new Error("Fiscal enactment requires the qualified native development world");
  const bill = await billsCollection(db).findOne(
    {
      _id: new ObjectId(billId),
      countryId: "TER",
      category: "appropriations",
      status: { $in: ["signed", "veto_override"] },
    },
    { projection: { supplyPlan: 1 } }
  );
  if (
    !bill?.supplyPlan ||
    bill.supplyPlan.terenaCashPolicy !== plan.terenaCashPolicy ||
    bill.supplyPlan.periodStart !== plan.periodStart ||
    bill.supplyPlan.kind !== plan.kind ||
    !isDeepStrictEqual(bill.supplyPlan.lines, plan.lines)
  )
    throw new Error("Cash authority must match its actually enacted native bill");
  const grant = state.grants.find((row) => row.billId === billId);
  if (!grant) throw new Error("Enacted supply grant is missing");
  if (world.isProcessing && world.processingTargetTurn == null)
    throw new Error("Fiscal enactment requires the active processing clock");
  grant.effectiveTurn = terenaCashActivationTurn(
    grant.effectiveTurn,
    world.isProcessing
      ? world.processingTargetTurn!
      : world.currentTurn > 1
        ? world.currentTurn
        : undefined
  );
  if (grant.effectiveTurn > grant.through)
    throw new Error("Cash authority cannot activate after its enacted fiscal period");
  const parent = prior?.terenaCashLaws
    ?.filter((row) => row.kind === "annual" && row.effectiveTurn <= grant.effectiveTurn)
    .reduce<TerenaCashLaw | undefined>(
      (latest, row) => (!latest || row.effectiveTurn >= latest.effectiveTurn ? row : latest),
      undefined
    );
  if (plan.kind === "continuation" && !parent)
    throw new Error("Continuing cash supply requires prior enacted annual authority");
  const law: TerenaCashLaw = {
    policy: plan.terenaCashPolicy!,
    billId,
    kind: plan.kind,
    periodStart: plan.kind === "continuation" ? parent!.periodStart : plan.periodStart,
    effectiveTurn: grant.effectiveTurn,
    through:
      plan.kind === "continuation"
        ? Math.min(grant.through, grant.effectiveTurn + 3)
        : grant.through,
    lines: plan.kind === "continuation" ? parent!.lines : grant.lines,
    ...(plan.kind === "continuation" ? { originalBillId: parent!.billId } : {}),
  };
  const purposes = Object.keys(TERENA_PRIMARY_APPROPRIATIONS) as TerenaSpendingPurpose[];
  const outstandingByPurpose = Object.fromEntries(
    purposes.map((purpose) => [purpose, 0])
  ) as Record<TerenaSpendingPurpose, number>;
  for (const obligation of prior?.terenaUnpaidObligations ?? []) {
    if (obligation.status !== "outstanding" || obligation.periodStart !== law.periodStart) continue;
    const split = terenaObligationByPurpose(obligation);
    for (const purpose of purposes) outstandingByPurpose[purpose] += split[purpose];
  }
  const committedByPurpose = Object.fromEntries(purposes.map((purpose) => [purpose, 0])) as Record<
    TerenaSpendingPurpose,
    number
  >;
  for (const order of prior?.terenaProcurements ?? []) {
    if (order.status !== "committed" || order.periodStart !== law.periodStart) continue;
    committedByPurpose[order.purpose] += order.amount;
  }
  for (const purpose of purposes) {
    const consumed =
      (prior?.cashSpentByPeriod?.[law.periodStart]?.[purpose] ?? 0) +
      outstandingByPurpose[purpose] +
      committedByPurpose[purpose];
    if (terenaAnnualPurposeLimit(law, purpose) < consumed)
      throw new Error(
        "An appropriation amendment cannot erase paid, accrued or committed spending"
      );
  }
  state.terenaCashLaws = [...(prior?.terenaCashLaws ?? []), law];
}
