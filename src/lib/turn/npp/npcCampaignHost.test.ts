import { ObjectId, type Db, type Document } from "mongodb";
import { describe, expect, it } from "vitest";
import { processNpcCampaignManagement } from "./npcCampaignHost";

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
      !(expected instanceof ObjectId) &&
      !(expected instanceof Date)
    ) {
      const condition = expected as Document;
      if ("$in" in condition && Array.isArray(condition.$in)) {
        if (!condition.$in.some((value) => String(value) === String(actual))) return false;
      }
      if ("$ne" in condition && String(actual) === String(condition.$ne)) return false;
      if ("$exists" in condition && Boolean(actual !== undefined) !== Boolean(condition.$exists))
        return false;
      if (!("$in" in condition) && !("$ne" in condition) && !("$exists" in condition)) {
        if (JSON.stringify(actual) !== JSON.stringify(expected)) return false;
      }
    } else if (String(actual) !== String(expected)) {
      return false;
    }
  }
  return true;
}

function fakeDb(collections: Record<string, Document[]>) {
  const writes: Array<{ name: string; ops: Document[] }> = [];
  const db = {
    collection(name: string) {
      const rows = collections[name] ?? [];
      const cursor = {
        limit: () => cursor,
        sort: () => cursor,
        project: () => cursor,
        toArray: async () => rows.filter(Boolean),
      };
      return {
        find: (filter: Document = {}) => {
          const found = rows.filter((row) => matches(row, filter));
          const scoped = {
            limit: () => scoped,
            sort: () => scoped,
            project: () => scoped,
            toArray: async () => found,
          };
          return scoped;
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
        updateOne: async () => ({ matchedCount: 1, modifiedCount: 1, upsertedCount: 0 }),
        insertOne: async () => ({ insertedId: new ObjectId() }),
      };
    },
  };
  return { db: db as unknown as Db, writes };
}

function fixture(overrides: { campaign?: Document; npp?: Document; candidate?: Document } = {}) {
  const electionId = new ObjectId();
  const nppId = new ObjectId();
  const rivalId = new ObjectId();
  const campaignId = new ObjectId();
  const candidateRowId = new ObjectId();
  return {
    ids: { electionId, nppId, rivalId, campaignId, candidateRowId },
    collections: {
      gameState: [{ _id: "current", currentTurn: 100, preset: "2028-default" }],
      gameConfig: [{ _id: "default" }],
      exchangeRates: [{ currencyCode: "USD", baseRate: 1 }],
      campaigns: [
        {
          _id: campaignId,
          electionId,
          candidateId: nppId,
          candidateIsNPP: true,
          status: "active",
          funds: 100_000,
          actions: 20,
          campaignStrength: 0,
          fundraisingTree: { starter: false, a: 0, b: 0, c: 0 },
          groundGameTree: { starter: false, a: 0, b: 0, c: 0 },
          mediaSpendingTree: { starter: false, a: 0, b: 0, c: 0 },
          oppositionResearchTree: { starter: false, a: 0, b: 0, c: 0 },
          activityHistory: [],
          ...overrides.campaign,
        },
      ],
      elections: [
        {
          _id: electionId,
          countryId: "US",
          status: "active",
          startTurn: 90,
          endTurn: 120,
          primaryEndTurn: 95,
        },
      ],
      electionCandidates: [
        {
          _id: candidateRowId,
          electionId,
          characterId: nppId,
          nppId,
          isNPP: true,
          characterName: "Test Candidate",
          party: "1",
          status: "active",
          support: 50,
          ...overrides.candidate,
        },
        {
          _id: new ObjectId(),
          electionId,
          characterId: rivalId,
          isNPP: true,
          characterName: "Rival",
          party: "2",
          status: "active",
          support: 42,
        },
      ],
      npps: [
        {
          _id: nppId,
          name: "Test Candidate",
          party: "1",
          personality: { loyalty: 55, ambition: 65, stubbornness: 40 },
          politicalProfile: { policyPriorities: ["ISS_LABOR"] },
          favorability: 55,
          politicalInfluence: 40,
          currentOffice: null,
          retiredAt: null,
          ...overrides.npp,
        },
      ],
      nppEndorsements: [{ _id: new ObjectId(), electionId, candidateId: nppId, isActive: true }],
    } as Record<string, Document[]>,
  };
}

describe("NPC campaign management host", () => {
  it("spends campaign funds and actions on a bounded upgrade", async () => {
    const { collections } = fixture();
    const now = new Date("2026-12-23T12:00:00Z");
    const { db, writes } = fakeDb(collections);
    const result = await processNpcCampaignManagement(db, { now, currentTurn: 100 });
    expect(result.processed).toBe(1);
    expect(result.upgrades).toBe(1);
    expect(result.outreach).toBe(0);
    const campaignWrite = writes.find((write) => write.name === "campaigns");
    expect(campaignWrite?.ops).toHaveLength(1);
    const update = (campaignWrite?.ops[0] as { updateOne: { update: Document } }).updateOne.update;
    expect((update.$inc as Document).actions).toBeLessThan(0);
    expect((update.$inc as Document).funds).toBeLessThan(0);
    expect((update.$push as Document).activityHistory).toBeTruthy();
  });

  it("respects campaign cooldowns without writing", async () => {
    const { collections } = fixture({
      campaign: { activityHistory: [{ type: "upgrade", turnNumber: 98, timestamp: new Date() }] },
    });
    const { db, writes } = fakeDb(collections);
    const result = await processNpcCampaignManagement(db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: 100,
    });
    expect(result.upgrades + result.outreach + result.withdrawals).toBe(0);
    expect(writes).toHaveLength(0);
  });

  it("withdraws a hopeless campaign and archives it", async () => {
    const { collections } = fixture({
      campaign: {
        funds: 5_000,
        actions: 1,
        activityHistory: [],
      },
      candidate: { support: 12 },
      npp: { personality: { loyalty: 50, ambition: 55, stubbornness: 30 } },
    });
    collections.electionCandidates[1].support = 55;
    collections.nppEndorsements = [];
    const { db, writes } = fakeDb(collections);
    const result = await processNpcCampaignManagement(db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: 110,
    });
    expect(result.withdrawals).toBe(1);
    expect(writes.find((write) => write.name === "campaigns")?.ops).toHaveLength(1);
    expect(writes.find((write) => write.name === "electionCandidates")?.ops).toHaveLength(1);
  });

  it("skips retired NPP candidates", async () => {
    const { collections } = fixture({ npp: { retiredAt: new Date() } });
    const { db, writes } = fakeDb(collections);
    const result = await processNpcCampaignManagement(db, {
      now: new Date("2026-12-23T12:00:00Z"),
      currentTurn: 100,
    });
    expect(result.processed).toBe(0);
    expect(result.skipped).toBe(1);
    expect(writes).toHaveLength(0);
  });
});
