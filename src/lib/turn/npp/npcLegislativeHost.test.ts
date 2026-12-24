import { ObjectId, type Db, type Document } from "mongodb";
import { describe, expect, it } from "vitest";
import { processNpcWhipRecommendations } from "./npcLegislativeHost";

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
        findOne: async (filter: Document = {}) => rows.find((row) => matches(row, filter)) ?? null,
        bulkWrite: async (ops: Document[]) => {
          writes.push({ name, ops });
          return { insertedCount: 1, matchedCount: ops.length, modifiedCount: 1, upsertedCount: 1 };
        },
      };
    },
  };
  return { db: db as unknown as Db, writes };
}

const LEFT_PLATFORM = {
  ISS_LABOR: 1,
  ISS_WELFARE: 1,
  ISS_OWNERSHIP: 1,
  ISS_TRADE: -1,
  ISS_HOUSING: 0,
  ISS_CLIMATE: 0,
  ISS_LIBERTY: 1,
  ISS_IMMIGRATION: 1,
  ISS_POLICING: -1,
};

function fixture() {
  const nppId = new ObjectId();
  const billId = new ObjectId();
  return {
    ids: { nppId, billId },
    collections: {
      terenaAssemblyLeadershipTerms: [
        {
          _id: new ObjectId(),
          countryId: "TER",
          party: "1",
          partyName: "Labour",
          office: "whip",
          holderIdentity: `npp:${nppId.toHexString()}`,
          holderName: "Test Whip",
          isNPP: true,
          nppId,
          endedTurn: null,
        },
      ],
      npps: [
        {
          _id: nppId,
          name: "Test Whip",
          retiredAt: null,
          personality: { loyalty: 70, ambition: 60, stubbornness: 25 },
          politicalProfile: { institutionalLoyalty: 70 },
        },
      ],
      politicalParties: [
        {
          _id: new ObjectId(),
          countryId: "TER",
          sequentialId: 1,
          issuePositions: LEFT_PLATFORM,
          canonicalPartyId: "PARTY_LAB",
        },
      ],
      bills: [
        {
          _id: billId,
          countryId: "TER",
          status: "active",
          title: "Labour Bill",
          provisions: [{ type: "policy", economic: -1, social: -0.5 }],
          legislationTypeId: "type1",
          votingEndsOnTurn: 120,
        },
      ],
      legislationTypes: [{ _id: "type1", policyOptions: [] }],
      terenaWhipRecommendations: [],
    } as Record<string, Document[]>,
  };
}

describe("NPC whip recommendation host", () => {
  it("issues a bounded whip recommendation for an NPC whip", async () => {
    const { collections, ids } = fixture();
    const { db, writes } = fakeDb(collections);
    const result = await processNpcWhipRecommendations(db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: 100,
    });
    expect(result.whipsProcessed).toBe(1);
    expect(result.issued).toBe(1);
    const write = writes.find((entry) => entry.name === "terenaWhipRecommendations");
    expect(write?.ops.some((op) => "updateMany" in op)).toBe(true);
    const insertOp = write?.ops.find((op) => "updateOne" in op) as
      { updateOne: { filter: Document; update: { $setOnInsert: Document } } } | undefined;
    expect(insertOp).toBeTruthy();
    const doc = insertOp!.updateOne.update.$setOnInsert;
    expect(doc.countryId).toBe("TER");
    expect(doc.party).toBe("1");
    expect(String(doc.billId)).toBe(ids.billId.toHexString());
    expect(doc.recommendation).toBe("support");
    expect(doc.active).toBe(true);
    expect(doc.issuedByIdentity).toBe(`npp:${ids.nppId.toHexString()}`);
  });

  it("does not reissue a matching active recommendation", async () => {
    const { collections, ids } = fixture();
    collections.terenaWhipRecommendations = [
      {
        _id: new ObjectId(),
        countryId: "TER",
        party: "1",
        billId: ids.billId,
        recommendation: "support",
        active: true,
      },
    ];
    const { db, writes } = fakeDb(collections);
    const result = await processNpcWhipRecommendations(db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: 100,
    });
    expect(result.billsConsidered).toBe(1);
    expect(result.issued).toBe(0);
    expect(writes).toHaveLength(0);
  });

  it("coordinates a whip with a recorded coalition bargain", async () => {
    const { collections } = fixture();
    collections.bills[0].provisions = [{ type: "policy", economic: 1, social: 0.5 }];
    collections.bills[0].sponsorParty = "2";
    collections.bills[0].npcBargains = [{ party: "1" }];
    const { db, writes } = fakeDb(collections);
    const result = await processNpcWhipRecommendations(db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: 100,
    });
    expect(result.issued).toBe(1);
    const write = writes.find((entry) => entry.name === "terenaWhipRecommendations");
    const insertOp = write?.ops.find((op) => "updateOne" in op) as
      { updateOne: { update: { $setOnInsert: Document } } } | undefined;
    expect(insertOp?.updateOne.update.$setOnInsert.recommendation).toBe("support");
    expect(insertOp?.updateOne.update.$setOnInsert.note).toBe("Coalition partner on the bill");
  });

  it("skips retired NPC whips", async () => {
    const { collections } = fixture();
    collections.npps[0].retiredAt = new Date();
    const { db, writes } = fakeDb(collections);
    const result = await processNpcWhipRecommendations(db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: 100,
    });
    expect(result.whipsProcessed).toBe(0);
    expect(result.skipped).toBe(1);
    expect(writes).toHaveLength(0);
  });
});
