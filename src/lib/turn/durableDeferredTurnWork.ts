/**
 * Durable queue for deferred turn work that must survive a process death.
 *
 * In-memory deferred jobs are safe only for replaceable telemetry. A job whose
 * result is authoritative (a receipt or history row) is staged here inside the
 * same transaction as its completion proof and removed only after the handler
 * succeeds. Handlers must be idempotent, so a kill during the handler or its
 * cleanup replays without duplicating records or money.
 */
import type { Db, Document } from "mongodb";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { logger } from "@/lib/observability/logger";

export const DURABLE_DEFERRED_TASK_KIND = "durable-deferred-turn-task" as const;

export interface DurableDeferredTaskRecord<T = unknown> {
  _id: string;
  kind: typeof DURABLE_DEFERRED_TASK_KIND;
  label: string;
  turn: number;
  worldId: string;
  status: "pending";
  payload: T;
  createdAt: Date;
}

export type DurableDeferredTaskHandler = (db: Db, task: DurableDeferredTaskRecord) => Promise<void>;

export interface DurableDeferredReconcileResult {
  processed: string[];
  failed: Array<{ id: string; label: string; turn: number; message: string }>;
  remaining: number;
}

const handlers = new Map<string, DurableDeferredTaskHandler>();

/** Register the idempotent runner for one durable task label. */
export function registerDurableDeferredTaskHandler(
  label: string,
  handler: DurableDeferredTaskHandler
): void {
  handlers.set(label, handler);
}

export function durableDeferredTaskId(
  worldId: string,
  label: string,
  turn: number,
  key?: string
): string {
  return `durable-task:${worldId}:${label}:${turn}${key ? `:${key}` : ""}`;
}

/** Stage a pending task once. Re-staging the same turn keeps the first payload. */
export async function stageDurableDeferredTask<T>(
  db: Db,
  input: { label: string; turn: number; worldId: string; payload: T; key?: string }
): Promise<string> {
  const _id = durableDeferredTaskId(input.worldId, input.label, input.turn, input.key);
  await bankMoneyMovesCollection<DurableDeferredTaskRecord<T> & Document>(db).updateOne(
    { _id },
    {
      $setOnInsert: {
        _id,
        kind: DURABLE_DEFERRED_TASK_KIND,
        label: input.label,
        turn: input.turn,
        worldId: input.worldId,
        status: "pending",
        payload: input.payload,
        createdAt: new Date(),
      },
    },
    { upsert: true }
  );
  return _id;
}

export async function deleteDurableDeferredTask(db: Db, id: string): Promise<void> {
  await bankMoneyMovesCollection<DurableDeferredTaskRecord & Document>(db).deleteOne({
    _id: id,
    kind: DURABLE_DEFERRED_TASK_KIND,
  });
}

export async function countPendingDurableDeferredTasks(
  db: Db,
  filter: { throughTurn: number; includeCurrentTurn?: boolean; worldId?: string }
): Promise<number> {
  const turn =
    filter.includeCurrentTurn === false
      ? { $lt: filter.throughTurn }
      : { $lte: filter.throughTurn };
  return bankMoneyMovesCollection<DurableDeferredTaskRecord & Document>(db).countDocuments({
    kind: DURABLE_DEFERRED_TASK_KIND,
    status: "pending",
    turn,
    ...(filter.worldId ? { worldId: filter.worldId } : {}),
  });
}

/** Run pending tasks in turn order. A failed handler stays queued for retry. */
export async function reconcileDurableDeferredTasks(
  db: Db,
  options: { throughTurn: number; includeCurrentTurn?: boolean; worldId?: string }
): Promise<DurableDeferredReconcileResult> {
  const turn =
    options.includeCurrentTurn === false
      ? { $lt: options.throughTurn }
      : { $lte: options.throughTurn };
  const tasks = await bankMoneyMovesCollection<DurableDeferredTaskRecord & Document>(db)
    .find({
      kind: DURABLE_DEFERRED_TASK_KIND,
      status: "pending",
      turn,
      ...(options.worldId ? { worldId: options.worldId } : {}),
    })
    .sort({ turn: 1, _id: 1 })
    .toArray();
  const processed: string[] = [];
  const failed: DurableDeferredReconcileResult["failed"] = [];
  for (const task of tasks) {
    const handler = handlers.get(task.label);
    if (!handler) {
      failed.push({
        id: task._id,
        label: task.label,
        turn: task.turn,
        message: `No durable handler registered for ${task.label}`,
      });
      continue;
    }
    try {
      await handler(db, task);
      await deleteDurableDeferredTask(db, task._id);
      processed.push(task._id);
    } catch (error) {
      failed.push({
        id: task._id,
        label: task.label,
        turn: task.turn,
        message: error instanceof Error ? error.message : String(error),
      });
      logger.warn("Turn", `durable deferred work ${task.label} (turn ${task.turn}) failed`, {
        label: task.label,
        turn: task.turn,
        error,
      });
    }
  }
  const remaining = await countPendingDurableDeferredTasks(db, options);
  return { processed, failed, remaining };
}
