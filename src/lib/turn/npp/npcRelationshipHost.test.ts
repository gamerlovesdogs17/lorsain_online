import { ObjectId, type Db, type Document } from "mongodb";
import { describe, expect, it } from "vitest";
import { processNpcPoliticalRelationships } from "./npcRelationshipHost";

function getPath(doc: Document, key: string): unknown {
  return key.split(".").reduce<unknown>((value, part) => {
    if (value && typeof value === "object") return (value as Document)[part];
    return undefined;
  }, doc);
}

function matches(doc: Document, filter: Document): boolean {
  for (const [key, expected] of Object.entries(filter)) {
    const actual = getPath(doc, key);
    if (
      expected &&
      typeof expected === "object" &&
      !Array.isArray(expected) &&
      !(expected instanceof ObjectId)
    ) {
      const condition = expected as Document;
      if ("$in" in condition && Array.isArray(condition.$in)) {
        if (!condition.$in.some((value) => String(value) === String(actual))) return false;
        continue;
      }
      if ("$ne" in condition) {
        if (String(actual) === String(condition.$ne)) return false;
        if (condition.$ne === null && actual == null) return false;
        continue;
      }
    }
    if (String(actual) !== String(expected)) return false;
  }
  return true;
}

function fakeDb(collections: Record<string, Document[]>) {
  const writes: Array<{ name: string; ops: Document[] }> = [];
  const db = {
    collection(name: string) {
      const rows = collections[name] ?? [];
      return {
        find: (filter: Document = {}) => {
          const found = rows.filter((row) => matches(row, filter));
          const cursor = {
            limit: () => cursor,
            sort: () => cursor,
            toArray: async () => found,
          };
          return cursor;
        },
        bulkWrite: async (ops: Document[]) => {
          writes.push({ name, ops });
          return {
            insertedCount: 0,
            matchedCount: ops.length,
            modifiedCount: ops.length,
            upsertedCount: 0,
          };
        },
      };
    },
  };
  return { db: db as unknown as Db, writes };
}

function npp(id: ObjectId, seq: number, name: string): Document {
  return {
    _id: id,
    name,
    countryId: "TER",
    party: "1",
    homeState: "FDV",
    sequentialId: seq,
    personality: { loyalty: 70, ambition: 65, stubbornness: 35 },
    politicalProfile: {
      policyPriorities: ["ISS_LABOR", "ISS_WELFARE"],
      strategicPreference: "coalition_builder",
      memories: [],
      recentActivities: [],
    },
    favorability: 72,
    politicalInfluence: 65,
    policies: { economic: -2, social: -1 },
    retiredAt: null,
  };
}

describe("NPC political relationship host", () => {
  it("persists reciprocal alliance memories on both NPCs in one bulk write", async () => {
    const firstId = new ObjectId();
    const secondId = new ObjectId();
    const { db, writes } = fakeDb({
      npps: [npp(firstId, 1, "Alina Voss"), npp(secondId, 2, "Daria Soren")],
    });
    const result = await processNpcPoliticalRelationships(db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: 24,
      cadenceTurns: 1,
    });
    expect(result.sampled).toBe(2);
    expect(result.alliances).toBeGreaterThanOrEqual(1);
    const write = writes.find((entry) => entry.name === "npps");
    expect(write).toBeTruthy();
    const finalMemories = new Map<string, Array<{ summary?: string; actorId?: string }>>();
    for (const op of write?.ops ?? []) {
      const updateOne = (
        op as { updateOne?: { filter: { _id: ObjectId }; update: { $set: Document } } }
      ).updateOne;
      if (!updateOne) continue;
      const memories = updateOne.update.$set["politicalProfile.memories"] as Array<{
        summary?: string;
        actorId?: string;
      }>;
      finalMemories.set(String(updateOne.filter._id), memories);
    }
    const a = finalMemories.get(firstId.toHexString()) ?? [];
    const b = finalMemories.get(secondId.toHexString()) ?? [];
    expect(a.some((entry) => entry.actorId === secondId.toHexString())).toBe(true);
    expect(b.some((entry) => entry.actorId === firstId.toHexString())).toBe(true);
    expect(a.map((entry) => entry.summary).join(" ")).toContain("npc-rel:");
  });

  it("returns no writes when only one NPC exists in the country", async () => {
    const firstId = new ObjectId();
    const { db, writes } = fakeDb({ npps: [npp(firstId, 1, "Alina Voss")] });
    const result = await processNpcPoliticalRelationships(db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: 24,
      cadenceTurns: 1,
    });
    expect(result.sampled).toBe(0);
    expect(writes).toHaveLength(0);
  });
});
