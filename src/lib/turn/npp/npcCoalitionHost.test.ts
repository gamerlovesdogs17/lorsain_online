import { ObjectId, type Db, type Document } from "mongodb";
import { describe, expect, it } from "vitest";
import { processNpcBillCoalitions, processNpcCommitteeAmendments } from "./npcCoalitionHost";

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

describe("processNpcCommitteeAmendments", () => {
  it("adds amendment text only to NPC committee reviews that recommended an amendment", async () => {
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
    const set = op.updateOne.update.$set;
    const reviews = set.reviews as Document[];
    expect((reviews[0]!.amendment as Document).text).toContain("Finance and Budget");
    expect(reviews[1]!.amendment).toBeUndefined();
  });
});
