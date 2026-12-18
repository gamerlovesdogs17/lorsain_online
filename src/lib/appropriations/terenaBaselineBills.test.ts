import { ObjectId, type Db } from "mongodb";
import { describe, expect, it } from "vitest";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { tableBaselineBills } from "./baselineBills";

describe("native Terena fiscal proposal filing", () => {
  it("files a policy proposal behind the Speaker agenda with no fabricated vote or enactment", async () => {
    const db = Object.assign(createInMemoryDb(), {
      databaseName: "lorsain-2-dev-terena-processing-proposal-test",
      client: { options: { hosts: [{ host: "127.0.0.1" }] } },
    }) as unknown as Db;
    const sponsor = new ObjectId();
    await db.collection("npps").insertOne({
      _id: sponsor,
      countryId: "TER",
      name: "Seated member",
      party: "1",
      retiredAt: null,
    });
    await db.collection("electedOfficials").insertOne({
      countryId: "TER",
      officeType: "terAssembly",
      nppId: sponsor,
      isNPP: true,
      seatsHeld: 1,
    });
    await db.collection("federalBudget").insertOne({
      _id: "TER",
      countryId: "TER",
      fiscalYear: 2028,
      currencyCode: "TRN",
      revenue: { total: 1_101_600_000_000 },
      spending: { total: 1_198_800_000_000, debtInterest: 84_240_000_000, byCategory: {} },
    } as never);
    const target = {
      countryId: "TER" as const,
      chamber: "terAssembly",
      officeType: "terAssembly",
      periodStart: 1,
      terenaCashPolicy: "TER-DEV-FISCAL-1" as const,
    };
    expect(await tableBaselineBills(db, [target], 1, "2028-default")).toBe(1);
    const bill = await db.collection("bills").findOne({});
    expect(bill).toMatchObject({
      status: "proposed",
      floorLeadershipGate: true,
      sponsorId: sponsor,
      votes: {},
      votesFor: 0,
      votesAgainst: 0,
      votesAbstain: 0,
      supplyPlan: { terenaCashPolicy: "TER-DEV-FISCAL-1", kind: "annual", periodStart: 1 },
    });
    expect(bill?.votingEndsOnTurn).toBeUndefined();
    expect(await tableBaselineBills(db, [target], 1, "2028-default")).toBe(0);
    expect(await db.collection("bills").countDocuments()).toBe(1);
    expect((await db.collection("federalBudget").findOne({}))?.legislativeSupply).toBeUndefined();
    await expect(
      tableBaselineBills(
        db,
        [{ ...target, countryId: "US", chamber: "house", officeType: "house" }],
        1,
        "2028-default"
      )
    ).rejects.toThrow("national annual");
  });
});
