import { beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";

vi.mock("@/lib/turn/withTurnValueSettlement", () => ({
  withTurnValueSettlement: async (
    db: unknown,
    _phase: string,
    _turn: number,
    work: (tx: unknown) => Promise<unknown>
  ) => work(db),
  loadTurnValueWorldId: async () => "world-test",
}));

import {
  BOND_HISTORY_DEFERRED_LABEL,
  buildBondHistoryDeferredPayload,
  reconcileBondTurnDeferredWork,
  runBondHistoryDeferredTask,
} from "./bondTurnHistoryDeferred";
import {
  countPendingDurableDeferredTasks,
  stageDurableDeferredTask,
  DURABLE_DEFERRED_TASK_KIND,
  type DurableDeferredTaskRecord,
} from "./durableDeferredTurnWork";

let memory: ReturnType<typeof createInMemoryDb>;
let db: Db;

beforeEach(() => {
  memory = createInMemoryDb();
  db = memory as unknown as Db;
});

describe("deferred bond history durability", () => {
  it("writes the coupon receipt input and one history row through the durable queue", async () => {
    const bondId = new ObjectId();
    memory.seed("bondHistory", [
      {
        _id: `bond-history:${bondId}:4`,
        bondId,
        turn: 4,
        totalInterestPaid: 50,
        interestPaidSource: "settlement",
      },
    ]);
    const payload = buildBondHistoryDeferredPayload({
      activeBonds: [{ _id: bondId, marketPrice: 1.02, issuedAtTurn: 1 }],
      priceByBondId: new Map([[bondId.toString(), 2.5]]),
      fxByCurrency: new Map([["USD", 1]]),
      couponClaimsByBond: new Map([[bondId.toString(), 25]]),
      turn: 8,
      now: new Date("2026-01-01T00:00:00.000Z"),
      cadence: 4,
      fundedCouponCash: false,
    });

    const id = await stageDurableDeferredTask(db, {
      label: BOND_HISTORY_DEFERRED_LABEL,
      turn: 8,
      worldId: "world-test",
      payload,
    });
    const result = await reconcileBondTurnDeferredWork(db, {
      throughTurn: 8,
      includeCurrentTurn: true,
    });

    expect(result).toMatchObject({
      processed: [id],
      failed: [],
      remaining: 0,
      financialLogGroupsFlushed: 0,
    });
    const rows = await db.collection("bondHistory").find({ bondId, turn: 8 }).toArray();
    expect(rows).toEqual([
      expect.objectContaining({
        _id: `bond-history:${bondId}:8`,
        marketPrice: 2.5,
        totalInterestPaid: 75,
      }),
    ]);
    expect(await countPendingDurableDeferredTasks(db, { throughTurn: 8 })).toBe(0);

    const again = await reconcileBondTurnDeferredWork(db, {
      throughTurn: 8,
      includeCurrentTurn: true,
    });
    expect(again.processed).toEqual([]);
    expect(await db.collection("bondHistory").countDocuments({ bondId, turn: 8 })).toBe(1);
  });

  it("replays a staged payload after a kill without duplicating history", async () => {
    const bondId = new ObjectId();
    const payload = buildBondHistoryDeferredPayload({
      activeBonds: [{ _id: bondId, marketPrice: 1.02, issuedAtTurn: 1 }],
      priceByBondId: new Map([[bondId.toString(), 1.04]]),
      fxByCurrency: new Map([["USD", 1]]),
      couponClaimsByBond: new Map([[bondId.toString(), 10]]),
      turn: 8,
      now: new Date("2026-02-01T00:00:00.000Z"),
      cadence: 4,
      fundedCouponCash: false,
    });
    const task: DurableDeferredTaskRecord = {
      _id: "durable-task:world-test:bondTurn.bondHistory:8",
      kind: DURABLE_DEFERRED_TASK_KIND,
      label: BOND_HISTORY_DEFERRED_LABEL,
      turn: 8,
      worldId: "world-test",
      status: "pending",
      payload,
      createdAt: new Date(),
    };
    await runBondHistoryDeferredTask(db, task);
    await runBondHistoryDeferredTask(db, task);
    const rows = await db.collection("bondHistory").find({ bondId, turn: 8 }).toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.totalInterestPaid).toBe(10);
  });

  it("adds funded sovereign coupon claims to the paid-interest balance", async () => {
    const bondId = new ObjectId();
    memory.seed("sovereignCouponClaims", [
      {
        _id: "claim-1",
        settledTurn: 12,
        claim: { bondId: bondId.toString(), amountLocal: 100, anchorRate: 2 },
        bondAmountsAnchor: [{ bondId: bondId.toString(), amountAnchor: 50 }],
      },
    ]);
    memory.seed("bondHistory", [
      {
        _id: `bond-history:${bondId}:8`,
        bondId,
        turn: 8,
        totalInterestPaid: 75,
        interestPaidSource: "settlement",
      },
    ]);
    const payload = buildBondHistoryDeferredPayload({
      activeBonds: [{ _id: bondId, marketPrice: 1.01, issuedAtTurn: 1 }],
      priceByBondId: new Map(),
      fxByCurrency: new Map([["USD", 1]]),
      couponClaimsByBond: new Map(),
      turn: 12,
      now: new Date("2026-03-01T00:00:00.000Z"),
      cadence: 4,
      fundedCouponCash: true,
    });
    await stageDurableDeferredTask(db, {
      label: BOND_HISTORY_DEFERRED_LABEL,
      turn: 12,
      worldId: "world-test",
      payload,
    });
    await reconcileBondTurnDeferredWork(db, { throughTurn: 12, includeCurrentTurn: true });
    const row = await db.collection("bondHistory").findOne({ bondId, turn: 12 });
    expect(row?.totalInterestPaid).toBe(125);
  });

  it("rejects a malformed payload and leaves the task queued for repair", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const id = await stageDurableDeferredTask(db, {
      label: BOND_HISTORY_DEFERRED_LABEL,
      turn: 9,
      worldId: "world-test",
      payload: { broken: true },
    });
    const result = await reconcileBondTurnDeferredWork(db, {
      throughTurn: 9,
      includeCurrentTurn: true,
    });
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0]).toMatchObject({ id, label: BOND_HISTORY_DEFERRED_LABEL });
    expect(result.remaining).toBe(1);
    vi.restoreAllMocks();
  });
});
