import { describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import {
  countPendingDurableDeferredTasks,
  deleteDurableDeferredTask,
  reconcileDurableDeferredTasks,
  registerDurableDeferredTaskHandler,
  stageDurableDeferredTask,
  type DurableDeferredTaskRecord,
} from "./durableDeferredTurnWork";

function testDb(): Db {
  return createInMemoryDb() as unknown as Db;
}

let labelCounter = 0;
function label(): string {
  labelCounter += 1;
  return `test.durable.${labelCounter}`;
}

describe("durable deferred turn work", () => {
  it("stages a task once, runs it once, and removes the durable row", async () => {
    const db = testDb();
    const name = label();
    const seen: DurableDeferredTaskRecord[] = [];
    registerDurableDeferredTaskHandler(name, async (_db, task) => {
      seen.push(task);
    });

    const firstId = await stageDurableDeferredTask(db, {
      label: name,
      turn: 7,
      worldId: "world-a",
      payload: { value: 1 },
    });
    const secondId = await stageDurableDeferredTask(db, {
      label: name,
      turn: 7,
      worldId: "world-a",
      payload: { value: 2 },
    });
    expect(secondId).toBe(firstId);
    expect(await countPendingDurableDeferredTasks(db, { throughTurn: 7 })).toBe(1);

    const result = await reconcileDurableDeferredTasks(db, {
      throughTurn: 7,
      worldId: "world-a",
    });
    expect(result).toMatchObject({ processed: [firstId], failed: [], remaining: 0 });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.payload).toEqual({ value: 1 });
    expect(await countPendingDurableDeferredTasks(db, { throughTurn: 7 })).toBe(0);

    const second = await reconcileDurableDeferredTasks(db, {
      throughTurn: 7,
      worldId: "world-a",
    });
    expect(second).toMatchObject({ processed: [], failed: [], remaining: 0 });
  });

  it("keeps a failed task queued and succeeds on a later reconciliation", async () => {
    const db = testDb();
    const name = label();
    let attempts = 0;
    registerDurableDeferredTaskHandler(name, async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("transient failure");
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await stageDurableDeferredTask(db, {
      label: name,
      turn: 3,
      worldId: "world-a",
      payload: {},
    });
    const first = await reconcileDurableDeferredTasks(db, {
      throughTurn: 3,
      worldId: "world-a",
    });
    expect(first.failed).toHaveLength(1);
    expect(first.failed[0]).toMatchObject({ label: name, turn: 3, message: "transient failure" });
    expect(first.remaining).toBe(1);
    expect(await countPendingDurableDeferredTasks(db, { throughTurn: 3 })).toBe(1);

    const second = await reconcileDurableDeferredTasks(db, {
      throughTurn: 3,
      worldId: "world-a",
    });
    expect(second).toMatchObject({ failed: [], remaining: 0 });
    expect(second.processed).toHaveLength(1);
    expect(attempts).toBe(2);
    vi.restoreAllMocks();
  });

  it("reports an unknown handler without dropping its task", async () => {
    const db = testDb();
    await stageDurableDeferredTask(db, {
      label: "test.unknown.handler",
      turn: 4,
      worldId: "world-a",
      payload: {},
    });
    const result = await reconcileDurableDeferredTasks(db, {
      throughTurn: 4,
      worldId: "world-a",
    });
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0]?.message).toContain("No durable handler");
    expect(result.remaining).toBe(1);
  });

  it("leaves the current turn to the after-turn drain unless including it", async () => {
    const db = testDb();
    const name = label();
    const seen: number[] = [];
    registerDurableDeferredTaskHandler(name, async (_db, task) => void seen.push(task.turn));
    const first = await stageDurableDeferredTask(db, {
      label: name,
      turn: 5,
      worldId: "world-a",
      payload: {},
    });
    const priorResult = await reconcileDurableDeferredTasks(db, {
      throughTurn: 5,
      includeCurrentTurn: false,
      worldId: "world-a",
    });
    expect(priorResult.processed).toEqual([]);
    expect(seen).toEqual([]);

    const resumedResult = await reconcileDurableDeferredTasks(db, {
      throughTurn: 5,
      includeCurrentTurn: true,
      worldId: "world-a",
    });
    expect(resumedResult.processed).toEqual([first]);
    expect(seen).toEqual([5]);

    const lateId = await stageDurableDeferredTask(db, {
      label: name,
      turn: 6,
      worldId: "world-a",
      payload: {},
    });
    expect(await countPendingDurableDeferredTasks(db, { throughTurn: 5 })).toBe(0);
    await deleteDurableDeferredTask(db, lateId);
    expect(await countPendingDurableDeferredTasks(db, { throughTurn: 6 })).toBe(0);
  });
});
