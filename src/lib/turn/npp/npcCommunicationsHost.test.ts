import { ObjectId, type Db, type Document } from "mongodb";
import { describe, expect, it } from "vitest";
import { npcCommunicationSlot } from "./npcCommunicationsRules";
import { processNpcPoliticalCommunications } from "./npcCommunicationsHost";

function getPath(doc: Document, key: string): unknown {
  return key.split(".").reduce<unknown>((value, part) => {
    if (value && typeof value === "object") return (value as Document)[part];
    return undefined;
  }, doc);
}

function matches(doc: Document, filter: Document): boolean {
  for (const [key, expected] of Object.entries(filter)) {
    if (key === "$or" && Array.isArray(expected)) {
      if (!expected.some((clause) => matches(doc, clause as Document))) return false;
      continue;
    }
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
            modifiedCount: 0,
            upsertedCount: ops.length,
          };
        },
      };
    },
  };
  return { db: db as unknown as Db, writes };
}

function eligibleTurn(id: string, cadence = 24): number {
  for (let turn = 0; turn <= cadence * 2; turn++) {
    if (npcCommunicationSlot(id, turn, cadence).eligible) return turn;
  }
  throw new Error("No eligible turn");
}

function fixture() {
  const nppId = new ObjectId();
  const electionId = new ObjectId();
  return {
    ids: { nppId, electionId },
    collections: {
      npps: [
        {
          _id: nppId,
          name: "Alina Voss",
          countryId: "TER",
          party: "1",
          homeState: "Valen",
          sequentialId: 7,
          currentOffice: null,
          retiredAt: null,
          politicalProfile: {
            policyPriorities: ["ISS_LABOR"],
            strategicPreference: "coalition_builder",
          },
        },
      ],
      politicalParties: [
        { _id: new ObjectId(), countryId: "TER", sequentialId: 1, name: "Labour Party" },
      ],
      electionCandidates: [
        {
          _id: new ObjectId(),
          electionId,
          nppId,
          characterId: nppId,
          isNPP: true,
          status: "active",
        },
      ],
      elections: [
        {
          _id: electionId,
          countryId: "TER",
          status: "active",
          electionType: "terAssembly",
          state: "Valen",
        },
      ],
      newsPosts: [],
    } as Record<string, Document[]>,
  };
}

describe("NPC political communications host", () => {
  it("publishes one deterministic Chronicle post on an eligible turn", async () => {
    const { collections, ids } = fixture();
    const turn = eligibleTurn(ids.nppId.toHexString(), 24);
    const now = new Date("2026-12-23T12:00:00Z");
    const { db, writes } = fakeDb(collections);
    const result = await processNpcPoliticalCommunications(db, {
      now,
      currentTurn: turn,
      cadenceTurns: 24,
    });
    expect(result.sampled).toBe(1);
    expect(result.published).toBe(1);
    const write = writes.find((entry) => entry.name === "newsPosts");
    expect(write?.ops).toHaveLength(1);
    const op = write?.ops[0] as {
      updateOne: { filter: { _id: ObjectId }; update: { $setOnInsert: Document } };
    };
    const post = op.updateOne.update.$setOnInsert;
    expect(post.isSystem).toBe(true);
    expect(post.authorName).toBe("Alina Voss");
    expect(post.category).toBe("election");
    expect(post.title).toContain("Alina Voss");
    expect(post.eventRefs).toEqual([`npc-comm:${ids.nppId.toHexString()}`]);
    expect(post.createdAt).toBe(now);
    expect(String(post.content)).not.toMatch(/[\u2013\u2014]/);

    const second = fakeDb(collections);
    await processNpcPoliticalCommunications(second.db, {
      now,
      currentTurn: turn,
      cadenceTurns: 24,
    });
    const secondOp = second.writes.find((entry) => entry.name === "newsPosts")?.ops[0] as
      { updateOne: { filter: { _id: ObjectId } } } | undefined;
    expect(String(secondOp?.updateOne.filter._id)).toBe(String(op.updateOne.filter._id));
  });

  it("does not publish outside the cadence slot or for retired NPCs", async () => {
    const { collections, ids } = fixture();
    const turn = eligibleTurn(ids.nppId.toHexString(), 24);
    const off = fakeDb(collections);
    const offResult = await processNpcPoliticalCommunications(off.db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: turn + 1,
      cadenceTurns: 24,
    });
    expect(offResult.published).toBe(0);
    expect(off.writes).toHaveLength(0);
    collections.npps[0].retiredAt = new Date();
    const retired = fakeDb(collections);
    const retiredResult = await processNpcPoliticalCommunications(retired.db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: turn,
      cadenceTurns: 24,
    });
    expect(retiredResult.sampled).toBe(0);
    expect(retired.writes).toHaveLength(0);
  });
});
