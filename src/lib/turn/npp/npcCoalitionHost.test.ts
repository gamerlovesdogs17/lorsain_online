import { ObjectId, type Db, type Document } from "mongodb";
import { describe, expect, it } from "vitest";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { processNpcBillCoalitions } from "./npcCoalitionHost";

function getPath(doc: Document, key: string): unknown {
  return key.split(".").reduce<unknown>((value, part) => {
    if (value && typeof value === "object") return (value as Document)[part];
    return undefined;
  }, doc);
}

function matches(doc: Document, filter: Document): boolean {
  for (const [key, expected] of Object.entries(filter)) {
    if (key === "$or") continue;
    const actual = getPath(doc, key);
    if (Array.isArray(actual)) {
      if (
        expected &&
        typeof expected === "object" &&
        !(expected instanceof ObjectId) &&
        "$ne" in (expected as Document)
      ) {
        if (actual.some((row) => String(row) === String((expected as Document).$ne))) return false;
        continue;
      }
    }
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
        if (condition.$ne === null && actual == null) return false;
        if (String(actual) === String(condition.$ne)) return false;
        continue;
      }
    }
    if (String(actual) !== String(expected)) return false;
  }
  return true;
}

function fakeDb(collections: Record<string, Document[]>) {
  const writes: Array<{ name: string; ops: Document[] }> = [];
  const updates: Array<{ name: string; filter: Document; update: Document }> = [];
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
        findOne: async (filter: Document = {}) => rows.find((row) => matches(row, filter)) ?? null,
        bulkWrite: async (ops: Document[]) => {
          writes.push({ name, ops });
          return { insertedCount: 1, matchedCount: ops.length, modifiedCount: 1 };
        },
        updateOne: async (filter: Document, update: Document) => {
          updates.push({ name, filter, update });
          return { matchedCount: 1, modifiedCount: 1 };
        },
      };
    },
  };
  return { db: db as unknown as Db, writes, updates };
}

const LEFT = {
  ISS_LABOR: 1,
  ISS_WELFARE: 1,
  ISS_OWNERSHIP: 1,
  ISS_TRADE: -1,
  ISS_LIBERTY: 1,
  ISS_IMMIGRATION: 1,
  ISS_POLICING: -1,
};

describe("processNpcBillCoalitions", () => {
  it("adds one close partner as co-sponsor with a recorded bargaining amendment", async () => {
    const partnerNppId = new ObjectId();
    const billId = new ObjectId();
    const { db, writes } = fakeDb({
      electedOfficials: [
        {
          _id: new ObjectId(),
          countryId: "TER",
          officeType: "terAssembly",
          party: "1",
          seatsHeld: 180,
        },
        {
          _id: new ObjectId(),
          countryId: "TER",
          officeType: "terAssembly",
          party: "2",
          seatsHeld: 120,
        },
        {
          _id: new ObjectId(),
          countryId: "TER",
          officeType: "terAssembly",
          party: "4",
          nppId: partnerNppId,
          isNPP: true,
          seatsHeld: 30,
        },
      ],
      politicalParties: [
        {
          sequentialId: 1,
          countryId: "TER",
          name: "Labour Party",
          issuePositions: LEFT,
          chairNppId: null,
        },
        {
          sequentialId: 2,
          countryId: "TER",
          name: "Opposition Party",
          issuePositions: { ISS_LABOR: -1, ISS_WELFARE: -1, ISS_OWNERSHIP: -1, ISS_TRADE: 1 },
          chairNppId: null,
        },
        {
          sequentialId: 4,
          countryId: "TER",
          name: "Green Party",
          issuePositions: LEFT,
          chairNppId: partnerNppId,
        },
      ],
      npps: [
        {
          _id: partnerNppId,
          countryId: "TER",
          retiredAt: null,
          name: "Mira Sol",
          party: "4",
          sequentialId: 4,
        },
      ],
      bills: [
        {
          _id: billId,
          countryId: "TER",
          status: "active",
          title: "Hospital Funding Act",
          sponsorParty: "1",
          proposedAt: new Date("2026-12-20T00:00:00Z"),
        },
      ],
    });
    const result = await processNpcBillCoalitions(db, {
      now: new Date("2026-12-24T00:00:00Z"),
      currentTurn: 3,
    });
    expect(result.coSponsorships).toBe(1);
    expect(writes).toHaveLength(1);
    const op = writes[0]!.ops[0] as { updateOne: { update: { $push: Document } } };
    const sponsor = op.updateOne.update.$push.npcCoSponsors as Document;
    const bargain = op.updateOne.update.$push.npcBargains as Document;
    expect(sponsor.party).toBe("4");
    expect(bargain.party).toBe("4");
    expect((bargain.amendment as Document).text).toContain("Hospital Funding Act");
  });

  it("does not duplicate an existing co-sponsor party", async () => {
    const billId = new ObjectId();
    const partnerNppId = new ObjectId();
    const { db, writes } = fakeDb({
      electedOfficials: [
        {
          _id: new ObjectId(),
          countryId: "TER",
          officeType: "terAssembly",
          party: "1",
          seatsHeld: 180,
        },
        {
          _id: new ObjectId(),
          countryId: "TER",
          officeType: "terAssembly",
          party: "4",
          nppId: partnerNppId,
          isNPP: true,
          seatsHeld: 30,
        },
      ],
      politicalParties: [
        {
          sequentialId: 1,
          countryId: "TER",
          name: "Labour Party",
          issuePositions: LEFT,
          chairNppId: null,
        },
        {
          sequentialId: 4,
          countryId: "TER",
          name: "Green Party",
          issuePositions: LEFT,
          chairNppId: partnerNppId,
        },
      ],
      npps: [
        {
          _id: partnerNppId,
          countryId: "TER",
          retiredAt: null,
          name: "Mira Sol",
          party: "4",
          sequentialId: 4,
        },
      ],
      bills: [
        {
          _id: billId,
          countryId: "TER",
          status: "active",
          title: "Hospital Funding Act",
          sponsorParty: "1",
          npcCoSponsors: [{ party: "4" }],
        },
      ],
    });
    const result = await processNpcBillCoalitions(db, {
      now: new Date("2026-12-24T00:00:00Z"),
      currentTurn: 3,
    });
    expect(result.coSponsorships).toBe(0);
    expect(writes).toHaveLength(0);
  });

  it("chooses a seated party member when the party chair holds no Assembly seat", async () => {
    const billId = new ObjectId();
    const chairNppId = new ObjectId();
    const seatedNppId = new ObjectId();
    const { db, writes } = fakeDb({
      electedOfficials: [
        {
          _id: new ObjectId(),
          countryId: "TER",
          officeType: "terAssembly",
          party: "1",
          seatsHeld: 180,
        },
        {
          _id: new ObjectId(),
          countryId: "TER",
          officeType: "terAssembly",
          party: "4",
          nppId: seatedNppId,
          isNPP: true,
          seatsHeld: 1,
        },
      ],
      politicalParties: [
        {
          sequentialId: 1,
          countryId: "TER",
          name: "Labour Party",
          issuePositions: LEFT,
          chairNppId: null,
        },
        {
          sequentialId: 4,
          countryId: "TER",
          name: "Green Party",
          issuePositions: LEFT,
          chairNppId,
        },
      ],
      npps: [
        {
          _id: chairNppId,
          countryId: "TER",
          retiredAt: null,
          name: "Party Chair",
          party: "4",
          sequentialId: 4,
        },
        {
          _id: seatedNppId,
          countryId: "TER",
          retiredAt: null,
          name: "Seated Member",
          party: "4",
          sequentialId: 5,
        },
      ],
      bills: [
        {
          _id: billId,
          countryId: "TER",
          status: "active",
          title: "Hospital Funding Act",
          sponsorParty: "1",
          proposedAt: new Date("2026-12-20T00:00:00Z"),
        },
      ],
    });
    const result = await processNpcBillCoalitions(db, {
      now: new Date("2026-12-24T00:00:00Z"),
      currentTurn: 3,
    });
    expect(result.coSponsorships).toBe(1);
    const op = writes[0]!.ops[0] as { updateOne: { update: { $push: Document } } };
    const sponsor = op.updateOne.update.$push.npcCoSponsors as Document;
    expect(String(sponsor.nppId)).toBe(seatedNppId.toHexString());
    expect(sponsor.name).toBe("Seated Member");
  });

  it("skips a partner party with no seated NPC Assembly member", async () => {
    const billId = new ObjectId();
    const chairNppId = new ObjectId();
    const { db, writes } = fakeDb({
      electedOfficials: [
        {
          _id: new ObjectId(),
          countryId: "TER",
          officeType: "terAssembly",
          party: "1",
          seatsHeld: 180,
        },
        {
          _id: new ObjectId(),
          countryId: "TER",
          officeType: "terAssembly",
          party: "4",
          nppId: null,
          isNPP: false,
          seatsHeld: 30,
        },
      ],
      politicalParties: [
        {
          sequentialId: 1,
          countryId: "TER",
          name: "Labour Party",
          issuePositions: LEFT,
          chairNppId: null,
        },
        {
          sequentialId: 4,
          countryId: "TER",
          name: "Green Party",
          issuePositions: LEFT,
          chairNppId,
        },
      ],
      npps: [
        {
          _id: chairNppId,
          countryId: "TER",
          retiredAt: null,
          name: "Party Chair",
          party: "4",
          sequentialId: 4,
        },
      ],
      bills: [
        {
          _id: billId,
          countryId: "TER",
          status: "active",
          title: "Hospital Funding Act",
          sponsorParty: "1",
          proposedAt: new Date("2026-12-20T00:00:00Z"),
        },
      ],
    });
    const result = await processNpcBillCoalitions(db, {
      now: new Date("2026-12-24T00:00:00Z"),
      currentTurn: 3,
    });
    expect(result.coSponsorships).toBe(0);
    expect(writes).toHaveLength(0);
  });
});

const FISCAL_OPTIONS = [
  { id: "l0", name: "No Fiscal Rule", effectDirection: -1, economic: -3, social: 0 },
  { id: "l1", name: "Debt Ceiling", effectDirection: -1, economic: -1.5, social: 0 },
  { id: "l2", name: "Medium-Term Framework", effectDirection: 0, economic: 0, social: 0 },
  { id: "l3", name: "Stabilising Rule", effectDirection: 1, economic: 1.5, social: 0 },
  { id: "l4", name: "Constitutional Budget Rule", effectDirection: 1, economic: 3, social: 0 },
];

function seedFiscalBill(overrides: Record<string, unknown> = {}) {
  const { db, memory } = createTransactionalMemoryDb();
  const billId = new ObjectId();
  const partnerNppId = new ObjectId();
  memory.seed("electedOfficials", [
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      party: "1",
      seatsHeld: 180,
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      party: "4",
      nppId: partnerNppId,
      isNPP: true,
      seatsHeld: 30,
    },
  ]);
  memory.seed("politicalParties", [
    {
      sequentialId: 1,
      countryId: "TER",
      name: "Labour Party",
      issuePositions: LEFT,
      chairNppId: null,
    },
    {
      sequentialId: 4,
      countryId: "TER",
      name: "Green Party",
      issuePositions: LEFT,
      chairNppId: partnerNppId,
    },
  ]);
  memory.seed("npps", [
    {
      _id: partnerNppId,
      countryId: "TER",
      retiredAt: null,
      name: "Mira Sol",
      party: "4",
      sequentialId: 4,
    },
  ]);
  memory.seed("legislationTypes", [
    { _id: "ter.economy.fiscal.primary", policyOptions: FISCAL_OPTIONS },
  ]);
  memory.seed("bills", [
    {
      _id: billId,
      countryId: "TER",
      status: "active",
      title: "Budget Funding Act",
      category: "economics",
      sponsorParty: "1",
      proposedAt: new Date("2026-12-20T00:00:00Z"),
      votes: {},
      votesFor: 0,
      votesAgainst: 0,
      votesAbstain: 0,
      provisions: [
        {
          type: "policy",
          legislationTypeId: "ter.economy.fiscal.primary",
          policyOptionId: "l3",
          effectDirection: 1,
          economic: 1.5,
          social: 0,
          policyOptionNameSnapshot: "Stabilising Rule",
          currentPolicyOptionIdSnapshot: "l0",
          currentPolicyOptionNameSnapshot: "No Fiscal Rule",
        },
      ],
      ...overrides,
    },
  ]);
  return { db, memory, billId, partnerNppId };
}

describe("coalition bargaining provision changes", () => {
  it("applies the agreed amendment to the bill provision before any vote", async () => {
    const { db, billId } = seedFiscalBill();
    const result = await processNpcBillCoalitions(db, {
      now: new Date("2026-12-24T00:00:00Z"),
      currentTurn: 3,
    });
    expect(result.coSponsorships).toBe(1);
    expect(result.provisionAmendments).toBe(1);
    const bill = await db.collection("bills").findOne({ _id: billId });
    const provision = (bill?.provisions as Document[])[0]!;
    expect(provision.policyOptionId).toBe("l2");
    expect(provision.effectDirection).toBe(0);
    expect(provision.economic).toBe(0);
    expect(provision.policyOptionNameSnapshot).toBe("Medium-Term Framework");
    expect(provision.currentPolicyOptionIdSnapshot).toBe("l0");
    expect(bill?.effectDirection).toBe(0);
    const bargain = (bill?.npcBargains as Document[])[0]!;
    expect(bargain.appliedChange).toMatchObject({
      legislationTypeId: "ter.economy.fiscal.primary",
      fromOptionId: "l3",
      toOptionId: "l2",
      fromOptionName: "Stabilising Rule",
      toOptionName: "Medium-Term Framework",
    });
    expect(String((bargain.amendment as Document).text)).toContain("Agreed provision change");
  });

  it("keeps provisions unchanged when a vote is already recorded", async () => {
    const { db, billId } = seedFiscalBill({
      votesFor: 1,
      votes: { "npp:1": "for" },
    });
    const result = await processNpcBillCoalitions(db, {
      now: new Date("2026-12-24T00:00:00Z"),
      currentTurn: 3,
    });
    expect(result.coSponsorships).toBe(1);
    expect(result.provisionAmendments).toBe(0);
    const bill = await db.collection("bills").findOne({ _id: billId });
    expect((bill?.provisions as Document[])[0]!.policyOptionId).toBe("l3");
    const bargain = (bill?.npcBargains as Document[])[0]!;
    expect(bargain.appliedChange).toBeUndefined();
    expect(String((bargain.amendment as Document).text)).not.toContain("Agreed provision change");
  });
});
