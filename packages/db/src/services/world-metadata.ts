/**
 * Concurrent-safe world_state.metadata updates.
 * Always re-read under the same transaction and merge patches; never write a stale full object.
 */
import { eq, sql } from "drizzle-orm";
import type { Database } from "../index";
import { worldState } from "../schema";

export type Meta = Record<string, unknown>;

export function readMeta(raw: unknown): Meta {
  return raw && typeof raw === "object" ? { ...(raw as Meta) } : {};
}

/** Deep-ish merge for plain metadata objects (one level of nested objects replaced by patch). */
export function mergeMeta(base: Meta, patch: Meta): Meta {
  return { ...base, ...patch };
}

/**
 * Apply a patcher that receives the latest metadata and returns the next metadata.
 * Uses a transaction + row lock so concurrent writers cannot clobber each other.
 */
export async function updateWorldMetadata(
  db: Database,
  patcher: (meta: Meta, row: typeof worldState.$inferSelect) => Meta | Promise<Meta>,
): Promise<{ ok: true; meta: Meta; row: typeof worldState.$inferSelect } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const rows = await tx.execute(
      sql`select * from world_state limit 1 for update`,
    );
    // drizzle execute shape varies — fall back to select
    const locked = await tx.select().from(worldState).limit(1);
    const row = locked[0];
    if (!row) return { ok: false as const, error: "World not initialized" };
    const meta = readMeta(row.metadata);
    const next = await patcher(meta, row);
    const [updated] = await tx
      .update(worldState)
      .set({ metadata: next })
      .where(eq(worldState.id, row.id))
      .returning();
    void rows;
    return { ok: true as const, meta: next, row: updated ?? row };
  });
}

/**
 * Conditional metadata update: patcher runs; if predicate fails after re-read, abort.
 */
export async function updateWorldMetadataIf(
  db: Database,
  opts: {
    predicate: (meta: Meta, row: typeof worldState.$inferSelect) => boolean;
    patcher: (meta: Meta, row: typeof worldState.$inferSelect) => Meta | Promise<Meta>;
  },
): Promise<
  | { ok: true; meta: Meta; row: typeof worldState.$inferSelect }
  | { ok: false; error: string; reason: "predicate" | "missing" }
> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select id from world_state limit 1 for update`);
    const locked = await tx.select().from(worldState).limit(1);
    const row = locked[0];
    if (!row) return { ok: false as const, error: "World not initialized", reason: "missing" as const };
    const meta = readMeta(row.metadata);
    if (!opts.predicate(meta, row)) {
      return { ok: false as const, error: "Condition failed", reason: "predicate" as const };
    }
    const next = await opts.patcher(meta, row);
    const [updated] = await tx
      .update(worldState)
      .set({ metadata: next })
      .where(eq(worldState.id, row.id))
      .returning();
    return { ok: true as const, meta: next, row: updated ?? row };
  });
}
