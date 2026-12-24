import { ObjectId, type Db, type Document } from "mongodb";
import { describe, expect, it } from "vitest";
import { processNpcPartyManagement } from "./npcPartyHost";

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
      const scoped = {
        limit: () => scoped,
        sort: () => scoped,
        toArray: async () => rows.filter((row) => matches(row, {})),
      };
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

describe("NPC party management host", () => {
  it("adjusts an NPC chair's platform and investment budget with a chair guard", async () => {
    const partyId = new ObjectId();
    const chairId = new ObjectId();
    const { db, writes } = fakeDb({
      politicalParties: [
        {
          _id: partyId,
          countryId: "TER",
          sequentialId: 1,
          treasury: 400_000,
          politicalStrength: 10,
          politicalStrengthCap: 100,
          psInvestmentBudget: 0,
          issuePositions: {
            ISS_LABOR: -0.2,
            ISS_WELFARE: -0.2,
            ISS_OWNERSHIP: 0,
            ISS_TRADE: 0.4,
            ISS_LIBERTY: 0,
            ISS_IMMIGRATION: 0,
            ISS_POLICING: 0,
          },
          platformRevision: 2,
          chairId: null,
          chairNppId: chairId,
          isDefunct: false,
        },
      ],
      npps: [
        {
          _id: chairId,
          name: "Chair",
          retiredAt: null,
          policies: { economic: -3, social: -2 },
          personality: { ambition: 70, loyalty: 60, stubbornness: 40 },
          politicalProfile: { policyPriorities: ["ISS_LABOR", "ISS_WELFARE"] },
        },
      ],
    });
    const result = await processNpcPartyManagement(db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: 100,
    });
    expect(result.processed).toBe(1);
    expect(result.platformUpdates).toBe(1);
    expect(result.budgetUpdates).toBe(1);
    const write = writes.find((entry) => entry.name === "politicalParties");
    expect(write?.ops).toHaveLength(1);
    const op = write?.ops[0] as { updateOne: { filter: Document; update: { $set: Document } } };
    expect(String(op.updateOne.filter.chairNppId)).toBe(chairId.toHexString());
    expect(op.updateOne.update.$set.platformUpdatedByNppId).toBe(chairId);
    expect(op.updateOne.update.$set.platformRevision).toBe(3);
    expect(op.updateOne.update.$set.psInvestmentBudget).toBeGreaterThan(0);
    expect(op.updateOne.update.$set.issuePositions).toBeTruthy();
  });

  it("skips parties whose NPC chair is retired or missing", async () => {
    const partyId = new ObjectId();
    const chairId = new ObjectId();
    const { db, writes } = fakeDb({
      politicalParties: [
        {
          _id: partyId,
          countryId: "TER",
          sequentialId: 1,
          treasury: 400_000,
          politicalStrength: 10,
          politicalStrengthCap: 100,
          psInvestmentBudget: 0,
          issuePositions: { ISS_LABOR: 0 },
          chairId: null,
          chairNppId: chairId,
          isDefunct: false,
        },
      ],
      npps: [{ _id: chairId, retiredAt: new Date(), policies: { economic: -2, social: 0 } }],
    });
    const result = await processNpcPartyManagement(db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: 100,
    });
    expect(result.processed).toBe(0);
    expect(result.skipped).toBe(1);
    expect(writes).toHaveLength(0);
  });

  it("leaves a player-chaired party alone when a stale NPC chair id remains", async () => {
    const chairId = new ObjectId();
    const { db, writes } = fakeDb({
      politicalParties: [
        {
          _id: new ObjectId(),
          countryId: "TER",
          sequentialId: 1,
          treasury: 400_000,
          politicalStrength: 10,
          politicalStrengthCap: 100,
          psInvestmentBudget: 0,
          issuePositions: { ISS_LABOR: 0 },
          chairId: new ObjectId(),
          chairNppId: chairId,
          isDefunct: false,
        },
      ],
      npps: [
        {
          _id: chairId,
          retiredAt: null,
          policies: { economic: -3, social: -2 },
          personality: { ambition: 70 },
        },
      ],
    });
    const result = await processNpcPartyManagement(db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: 100,
    });
    expect(result.processed).toBe(0);
    expect(writes).toHaveLength(0);
  });
});
