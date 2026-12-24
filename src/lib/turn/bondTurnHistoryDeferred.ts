/**
 * Durable execution of the deferred bond history snapshot and its coupon
 * settlement receipt. The task is staged atomically with the bond-turn receipt,
 * so a process death after the bond phase cannot lose the turn's history.
 */
import type { Db } from "mongodb";
import type { Bond } from "@/lib/db/types";
import type { CurrencyCode } from "@/lib/constants/currencies";
import { sovereignCouponClaimsCollection } from "@/lib/db/repositories/sovereignCouponClaims";
import type { SovereignCouponClaimRecord } from "@/lib/banking/sovereignCouponPrefetch";
import { maybeTerminateForRecoveryDrill } from "@/lib/turn/faultInjection";
import { withTurnValueSettlement, loadTurnValueWorldId } from "@/lib/turn/withTurnValueSettlement";
import { flushTurnFinancialLog, snapshotBondHistory } from "@/lib/turn/bondTurnLedger";
import {
  DURABLE_DEFERRED_TASK_KIND,
  reconcileDurableDeferredTasks,
  registerDurableDeferredTaskHandler,
  deleteDurableDeferredTask,
  type DurableDeferredReconcileResult,
  type DurableDeferredTaskRecord,
} from "@/lib/turn/durableDeferredTurnWork";

export const BOND_HISTORY_DEFERRED_LABEL = "bondTurn.bondHistory";
export const BOND_HISTORY_DRILL_PHASE = "bondTurnHistory";

export interface BondHistoryDeferredPayload {
  activeBonds: Array<Pick<Bond, "_id" | "marketPrice" | "issuedAtTurn">>;
  priceByBondId: Array<[string, number]>;
  fxByCurrency: Array<[string, number]>;
  couponClaimsByBond: Array<[string, number]>;
  turn: number;
  now: Date;
  cadence: number;
  fundedCouponCash: boolean;
}

export interface BondHistoryDeferredInput {
  activeBonds: Array<Pick<Bond, "_id" | "marketPrice" | "issuedAtTurn">>;
  priceByBondId?: ReadonlyMap<string, number>;
  fxByCurrency: ReadonlyMap<CurrencyCode, number>;
  couponClaimsByBond: ReadonlyMap<string, number>;
  turn: number;
  now: Date;
  cadence: number;
  fundedCouponCash: boolean;
}

export function buildBondHistoryDeferredPayload(
  input: BondHistoryDeferredInput
): BondHistoryDeferredPayload {
  return {
    activeBonds: input.activeBonds,
    priceByBondId: [...(input.priceByBondId ?? new Map<string, number>())],
    fxByCurrency: [...input.fxByCurrency],
    couponClaimsByBond: [...input.couponClaimsByBond],
    turn: input.turn,
    now: input.now,
    cadence: input.cadence,
    fundedCouponCash: input.fundedCouponCash,
  };
}

function assertPayload(payload: unknown): asserts payload is BondHistoryDeferredPayload {
  if (!payload || typeof payload !== "object")
    throw new Error("Invalid durable bond history payload");
  const row = payload as Partial<BondHistoryDeferredPayload>;
  if (
    !Array.isArray(row.activeBonds) ||
    !Array.isArray(row.priceByBondId) ||
    !Array.isArray(row.fxByCurrency) ||
    !Array.isArray(row.couponClaimsByBond) ||
    !Number.isSafeInteger(row.turn) ||
    !(row.now instanceof Date) ||
    typeof row.cadence !== "number" ||
    typeof row.fundedCouponCash !== "boolean"
  )
    throw new Error("Invalid durable bond history payload");
}

export async function runBondHistoryDeferredTask(
  db: Db,
  task: DurableDeferredTaskRecord
): Promise<void> {
  assertPayload(task.payload);
  const payload = task.payload;
  maybeTerminateForRecoveryDrill(BOND_HISTORY_DRILL_PHASE, "start");
  const settledCouponClaims = await withTurnValueSettlement(
    db,
    "bond-paid-coupons",
    payload.turn,
    async (tx) => {
      const paid = new Map(payload.couponClaimsByBond);
      if (payload.fundedCouponCash) {
        const rows = await sovereignCouponClaimsCollection<SovereignCouponClaimRecord>(tx)
          .find(
            { settledTurn: payload.turn },
            {
              projection: {
                "claim.bondId": 1,
                "claim.amountLocal": 1,
                "claim.anchorRate": 1,
                bondAmountsAnchor: 1,
              },
            }
          )
          .toArray();
        for (const row of rows) {
          const { claim } = row;
          if (!Number.isFinite(claim.anchorRate) || claim.anchorRate <= 0)
            throw new Error("Paid sovereign coupon valuation is invalid");
          for (const part of row.bondAmountsAnchor ?? [
            { bondId: claim.bondId, amountAnchor: claim.amountLocal / claim.anchorRate },
          ])
            paid.set(part.bondId, (paid.get(part.bondId) ?? 0) + part.amountAnchor);
        }
      }
      return [...paid];
    }
  );
  maybeTerminateForRecoveryDrill(BOND_HISTORY_DRILL_PHASE, "after-receipt");
  await snapshotBondHistory({
    db,
    activeBonds: payload.activeBonds as Bond[],
    priceByBondId: new Map(payload.priceByBondId),
    paidInterestAnchorByBond: new Map(settledCouponClaims),
    fxByCurrency: new Map(payload.fxByCurrency as Array<[CurrencyCode, number]>),
    turn: payload.turn,
    now: new Date(payload.now),
    cadence: payload.cadence,
  });
  maybeTerminateForRecoveryDrill(BOND_HISTORY_DRILL_PHASE, "after-history");
}

registerDurableDeferredTaskHandler(BOND_HISTORY_DEFERRED_LABEL, runBondHistoryDeferredTask);

/** Run a staged task from its in-memory payload, then remove its durable row. */
export async function runStagedBondHistoryTask(
  db: Db,
  input: { id: string; turn: number; worldId: string; payload: BondHistoryDeferredPayload }
): Promise<void> {
  await runBondHistoryDeferredTask(db, {
    _id: input.id,
    kind: DURABLE_DEFERRED_TASK_KIND,
    label: BOND_HISTORY_DEFERRED_LABEL,
    turn: input.turn,
    worldId: input.worldId,
    status: "pending",
    payload: input.payload,
    createdAt: new Date(),
  });
  await deleteDurableDeferredTask(db, input.id);
}

export interface BondTurnDeferredReconcileResult extends DurableDeferredReconcileResult {
  financialLogGroupsFlushed: number;
}

/**
 * Reconcile bond history tasks and staged bond financial log rows through the
 * given turn. Safe to call on every turn: both queues are indexed and empty on
 * a normal drain.
 */
export async function reconcileBondTurnDeferredWork(
  db: Db,
  options: { throughTurn: number; includeCurrentTurn?: boolean }
): Promise<BondTurnDeferredReconcileResult> {
  const worldId = await loadTurnValueWorldId(db);
  const result = await reconcileDurableDeferredTasks(db, { ...options, worldId });
  const financialLogGroupsFlushed = await flushTurnFinancialLog(db, "bond", options.throughTurn);
  return { ...result, financialLogGroupsFlushed };
}
