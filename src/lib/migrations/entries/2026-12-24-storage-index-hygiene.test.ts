import { describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";
import {
  FUND_TRANSACTION_INDEX_PLANS,
  STORAGE_INDEX_DROPS,
  SUPERSEDED_FUND_TRANSACTION_INDEXES,
  migration,
} from "./2026-12-24-storage-index-hygiene";

function makeDb(options: { present?: string[]; error?: Error } = {}) {
  const present = new Set(options.present ?? []);
  const ops: string[] = [];
  const collection = vi.fn((name: string) => ({
    dropIndex: vi.fn(async (indexName: string) => {
      ops.push(`drop:${name}.${indexName}`);
      if (options.error) throw options.error;
      if (!present.has(indexName)) {
        throw Object.assign(new Error("index not found"), { code: 27 });
      }
      present.delete(indexName);
      return { ok: 1 };
    }),
    createIndex: vi.fn(async (_keys: unknown, indexOptions: { name: string }) => {
      ops.push(`create:${name}.${indexOptions.name}`);
      present.add(indexOptions.name);
      return indexOptions.name;
    }),
  }));
  return { db: { collection } as unknown as Db, collection, ops, present };
}

describe("2026-12-24-storage-index-hygiene", () => {
  it("creates canonical fund indexes before dropping superseded and redundant indexes", async () => {
    const { db, ops } = makeDb({
      present: [
        ...STORAGE_INDEX_DROPS.map((index) => index.name),
        ...SUPERSEDED_FUND_TRANSACTION_INDEXES,
      ],
    });
    const result = await migration.execute(db, { dryRun: false } as never);
    const firstDrop = ops.findIndex((op) => op.startsWith("drop:"));
    const lastCreate = ops.map((op, i) => (op.startsWith("create:") ? i : -1)).at(-1)!;
    expect(firstDrop).toBeGreaterThan(lastCreate);
    for (const plan of FUND_TRANSACTION_INDEX_PLANS) {
      expect(ops).toContain(`create:${plan.collection}.${plan.options.name}`);
    }
    expect(result.documentsUpdated).toBe(
      STORAGE_INDEX_DROPS.length +
        SUPERSEDED_FUND_TRANSACTION_INDEXES.length +
        FUND_TRANSACTION_INDEX_PLANS.length
    );
  });

  it("is idempotent when every target index is absent", async () => {
    const { db } = makeDb();
    const first = await migration.execute(db, { dryRun: false } as never);
    const second = await migration.execute(db, { dryRun: false } as never);
    expect((first.notes ?? []).filter((note) => note.includes("dropped"))).toEqual([]);
    expect(second.documentsUpdated).toBe(FUND_TRANSACTION_INDEX_PLANS.length);
    expect((second.notes ?? []).filter((note) => note.includes("not present"))).toHaveLength(
      STORAGE_INDEX_DROPS.length
    );
  });

  it("writes nothing on a dry run", async () => {
    const { db, collection } = makeDb();
    const result = await migration.execute(db, { dryRun: true } as never);
    expect(collection).not.toHaveBeenCalled();
    expect(result.documentsUpdated).toBe(0);
    expect((result.notes ?? []).some((note) => note.startsWith("would drop"))).toBe(true);
  });

  it("propagates real drop failures", async () => {
    const { db } = makeDb({ error: Object.assign(new Error("denied"), { code: 13 }) });
    await expect(migration.execute(db, { dryRun: false } as never)).rejects.toThrow("denied");
  });
});
