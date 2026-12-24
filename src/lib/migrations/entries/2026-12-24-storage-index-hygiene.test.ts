import { describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";
import {
  FUND_TRANSACTION_INDEX_PLANS,
  STORAGE_INDEX_DROPS,
  SUPERSEDED_FUND_TRANSACTION_INDEXES,
  migration,
} from "./2026-12-24-storage-index-hygiene";

function makeDb(options: { present?: string[]; error?: Error; blockConflicts?: boolean } = {}) {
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
      if (
        options.blockConflicts &&
        name === "indexFundTransactions" &&
        SUPERSEDED_FUND_TRANSACTION_INDEXES.some((legacy) => present.has(legacy))
      ) {
        const legacy = SUPERSEDED_FUND_TRANSACTION_INDEXES.find((entry) => present.has(entry));
        throw new Error(`Index already exists with a different name: ${legacy}`);
      }
      present.add(indexOptions.name);
      return indexOptions.name;
    }),
  }));
  return { db: { collection } as unknown as Db, collection, ops, present };
}

describe("2026-12-24-storage-index-hygiene", () => {
  it("drops superseded fund index names before creating canonical indexes", async () => {
    const { db, ops } = makeDb({
      present: [
        ...STORAGE_INDEX_DROPS.map((index) => index.name),
        ...SUPERSEDED_FUND_TRANSACTION_INDEXES,
      ],
      blockConflicts: true,
    });
    const result = await migration.execute(db, { dryRun: false } as never);
    const lastSupersededDrop = Math.max(
      ...SUPERSEDED_FUND_TRANSACTION_INDEXES.map((name) =>
        ops.indexOf(`drop:indexFundTransactions.${name}`)
      )
    );
    const firstCanonicalCreate = Math.min(
      ...FUND_TRANSACTION_INDEX_PLANS.map((plan) =>
        ops.indexOf(`create:${plan.collection}.${plan.options.name}`)
      )
    );
    expect(lastSupersededDrop).toBeGreaterThanOrEqual(0);
    expect(firstCanonicalCreate).toBeGreaterThan(lastSupersededDrop);
    for (const plan of FUND_TRANSACTION_INDEX_PLANS) {
      expect(ops).toContain(`create:${plan.collection}.${plan.options.name}`);
    }
    expect(result.documentsUpdated).toBe(
      STORAGE_INDEX_DROPS.length +
        SUPERSEDED_FUND_TRANSACTION_INDEXES.length +
        FUND_TRANSACTION_INDEX_PLANS.length
    );
  });

  it("upgrades a world whose legacy fund index names still exist", async () => {
    const { db, present } = makeDb({
      present: [...SUPERSEDED_FUND_TRANSACTION_INDEXES],
      blockConflicts: true,
    });
    await expect(migration.execute(db, { dryRun: false } as never)).resolves.toMatchObject({
      documentsUpdated:
        SUPERSEDED_FUND_TRANSACTION_INDEXES.length + FUND_TRANSACTION_INDEX_PLANS.length,
    });
    for (const plan of FUND_TRANSACTION_INDEX_PLANS)
      expect(present.has(plan.options.name)).toBe(true);
    for (const legacy of SUPERSEDED_FUND_TRANSACTION_INDEXES)
      expect(present.has(legacy)).toBe(false);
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
