import { ObjectId, type Db, type Document } from "mongodb";
import { beforeEach, describe, expect, it, vi } from "vitest";

const executeMock = vi.hoisted(() =>
  vi.fn(async (..._args: unknown[]) => ({ success: true, message: "ok" }))
);
vi.mock("@/lib/presidentialBillAction", () => ({
  executePresidentialBillAction: executeMock,
}));
vi.mock("@/lib/countries/ter/constitutionalAmendments", () => ({
  readTerenaConstitutionalOrder: vi.fn(async () => null),
}));

import { processNpcPresidentialBillDecisions } from "./npcExecutiveHost";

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
  return {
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
      };
    },
  } as unknown as Db;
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

function fixture(options: { humanPresident?: boolean; aligned?: boolean } = {}) {
  const nppId = new ObjectId();
  const billId = new ObjectId();
  const bill: Document = {
    _id: billId,
    countryId: "TER",
    status: "enrolled",
    title: "Deregulation Act",
    legislationTypeId: "ter.test.policy",
    provisions: [
      {
        legislationTypeId: "ter.test.policy",
        policyOptionId: "l1",
        effectDirection: options.aligned ? -1 : 1,
        economic: options.aligned ? -4 : 4,
        social: options.aligned ? -2 : 2,
      },
    ],
    votesFor: 220,
    votesAgainst: 190,
    presidentActionDeadlineOnTurn: 5,
  };
  return {
    ids: { nppId, billId },
    collections: {
      electedOfficials: [
        options.humanPresident
          ? {
              _id: new ObjectId(),
              countryId: "TER",
              officeType: "president",
              isNPP: false,
              nppId: null,
            }
          : {
              _id: new ObjectId(),
              countryId: "TER",
              officeType: "president",
              isNPP: true,
              nppId,
              party: "1",
              characterName: "President Vale",
            },
      ],
      npps: [
        {
          _id: nppId,
          name: "President Vale",
          retiredAt: null,
          favorability: 60,
          personality: { stubbornness: 65 },
        },
      ],
      politicalParties: [{ sequentialId: 1, countryId: "TER", issuePositions: LEFT }],
      bills: [bill],
      legislationTypes: [
        {
          _id: "ter.test.policy",
          policyOptions: [
            {
              id: "l1",
              effectDirection: options.aligned ? -1 : 1,
              economic: options.aligned ? -4 : 4,
              social: options.aligned ? 2 : -2,
            },
          ],
        },
      ],
    } as Record<string, Document[]>,
  };
}

beforeEach(() => executeMock.mockClear());

describe("processNpcPresidentialBillDecisions", () => {
  it("vetoes a conflicting enrolled bill when the override risk is acceptable", async () => {
    const { collections, ids } = fixture();
    const result = await processNpcPresidentialBillDecisions(fakeDb(collections), {
      now: new Date("2026-12-24T00:00:00Z"),
      currentTurn: 3,
    });
    expect(result.vetoed).toBe(1);
    expect(result.signed).toBe(0);
    expect(executeMock).toHaveBeenCalledTimes(1);
    expect(executeMock.mock.calls[0]?.[1]).toEqual(ids.billId);
    expect(executeMock.mock.calls[0]?.[3]).toBe("veto");
    expect(executeMock.mock.calls[0]?.[5]).toBe("npp");
  });

  it("signs a bill aligned with the governing platform", async () => {
    const { collections } = fixture({ aligned: true });
    const result = await processNpcPresidentialBillDecisions(fakeDb(collections), {
      now: new Date("2026-12-24T00:00:00Z"),
      currentTurn: 3,
    });
    expect(result.signed).toBe(1);
    expect(result.vetoed).toBe(0);
    expect(executeMock.mock.calls[0]?.[3]).toBe("sign");
  });

  it("does nothing when the president is a human character", async () => {
    const { collections } = fixture({ humanPresident: true });
    const result = await processNpcPresidentialBillDecisions(fakeDb(collections), {
      now: new Date("2026-12-24T00:00:00Z"),
      currentTurn: 3,
    });
    expect(result).toEqual({ considered: 0, signed: 0, vetoed: 0, skipped: 0 });
    expect(executeMock).not.toHaveBeenCalled();
  });
});
