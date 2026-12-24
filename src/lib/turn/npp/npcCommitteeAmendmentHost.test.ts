import { ObjectId, type Db, type Document } from "mongodb";
import { describe, expect, it } from "vitest";
import { processNpcCommitteeAmendments } from "./npcCommitteeAmendmentHost";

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
            projection: () => cursor,
            sort: () => cursor,
            limit: () => cursor,
            toArray: async () => found,
          };
          return cursor;
        },
        bulkWrite: async (ops: Document[]) => {
          writes.push({ name, ops });
          return { insertedCount: 1, matchedCount: ops.length, modifiedCount: 1 };
        },
      };
    },
  };
  return { db: db as unknown as Db, writes };
}

describe("processNpcCommitteeAmendments", () => {
  it("adds advisory amendment text only to NPC committee reviews that recommended an amendment", async () => {
    const { db, writes } = fakeDb({
      terenaAssemblyCommittees: [
        {
          _id: "finance-budget",
          name: "Finance and Budget",
          updatedAt: new Date("2026-12-23T00:00:00Z"),
          members: [
            { memberId: "npp:1", isNPP: true, party: "1", partyName: "Labour Party" },
            { memberId: "player:1", isNPP: false, party: "2", partyName: "Opposition Party" },
          ],
          reviews: [
            {
              billId: new ObjectId().toHexString(),
              billTitle: "Hospital Funding Act",
              memberId: "npp:1",
              recommendation: "recommend_amend",
            },
            {
              billId: new ObjectId().toHexString(),
              billTitle: "Tax Review Act",
              memberId: "player:1",
              recommendation: "recommend_amend",
            },
          ],
        },
      ],
    });
    const result = await processNpcCommitteeAmendments(db, {
      now: new Date("2026-12-24T00:00:00Z"),
      currentTurn: 3,
    });
    expect(result.amended).toBe(1);
    expect(writes).toHaveLength(1);
    const op = writes[0]!.ops[0] as { updateOne: { update: { $set: Document } } };
    const reviews = op.updateOne.update.$set.reviews as Document[];
    expect((reviews[0]!.amendment as Document).text).toContain("Finance and Budget");
    expect(reviews[1]!.amendment).toBeUndefined();
  });
});
