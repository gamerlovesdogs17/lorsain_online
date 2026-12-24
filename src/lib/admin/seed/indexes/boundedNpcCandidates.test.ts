import { describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { ensureBoundedNpcCandidateGuards } from "./boundedNpcCandidates";

function fixtureDb(options: { failCode?: number } = {}) {
  const created: Array<{ key: Record<string, unknown>; options: Record<string, unknown> }> = [];
  const collection = {
    async indexes() {
      if (created.length === 0) {
        const error = Object.assign(new Error("ns does not exist"), {
          code: options.failCode ?? 26,
        });
        throw error;
      }
      return created.map((row) => ({
        name: row.options.name,
        key: row.key,
        unique: row.options.unique,
        partialFilterExpression: row.options.partialFilterExpression,
      }));
    },
    async createIndex(key: Record<string, unknown>, indexOptions: Record<string, unknown>) {
      created.push({ key, options: indexOptions });
      return String(indexOptions.name);
    },
    async dropIndex() {},
  };
  const db = {
    collection: () => collection,
  } as unknown as Db;
  return { db, created };
}

describe("bounded NPC candidate index guards on a fresh database", () => {
  it("treats a missing collection as no existing indexes and creates both guards", async () => {
    const { db, created } = fixtureDb();
    await ensureBoundedNpcCandidateGuards(db);
    expect(created.map((row) => row.options.name)).toEqual([
      "unique_active_player_or_unbounded_npc_candidate",
      "unique_active_bounded_npc_nominee",
    ]);
    expect(created.every((row) => row.options.unique === true)).toBe(true);
  });

  it("still propagates index listing errors other than a missing namespace", async () => {
    const { db } = fixtureDb({ failCode: 13 });
    await expect(ensureBoundedNpcCandidateGuards(db)).rejects.toThrow("ns does not exist");
  });
});
