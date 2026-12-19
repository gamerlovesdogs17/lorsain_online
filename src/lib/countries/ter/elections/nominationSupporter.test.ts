import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { withSessionDb } from "@/lib/db/sessionDb";
import {
  REAL_MONGO_ENABLED,
  startIsolatedMongod,
  stopIsolatedMongod,
  type IsolatedMongod,
} from "@/lib/test-utils/realMongoFixture";
import { buildTerenaPresidentialMandate } from "../rules/presidentialElection";
import { terenaOpeningPresidentialFacts } from "../rules/presidentialEligibility";
import { authorizeTerenaNominationContest } from "./nominationAuthorization";
import { registerTerenaPresidentialFiling } from "./presidentialFiling";
import { registerTerenaCivicSupporter } from "./nominationSupporter";
import { inspectTerenaNominationApplication } from "./nominationApplication";
import canonicalParties from "../data/terena_parties.json";

const now = new Date("2026-12-19T06:00:00Z");
async function seed(db: Db) {
  const party = canonicalParties.parties.find((p) => p.id === "PARTY_CR")!;
  const chair = new ObjectId(),
    candidate = new ObjectId(),
    supporter = new ObjectId(),
    partyId = new ObjectId(),
    electionId = new ObjectId();
  await db.collection("gameState").insertOne({
    _id: "current" as never,
    preset: "2028-default",
    startingYear: 2028,
    currentTurn: 29,
    isProcessing: false,
  });
  await db.collection("elections").insertOne({
    _id: electionId,
    countryId: "TER",
    electionType: "president",
    state: "TER",
    totalSeats: 1,
    status: "upcoming",
    primaryEndTurn: 35,
    terenaPresidentialMandate: buildTerenaPresidentialMandate("2028-10-14"),
  });
  await db.collection("politicalParties").insertOne({
    _id: partyId,
    countryId: "TER",
    sequentialId: 1,
    name: party.name,
    chairId: null,
    chairNppId: chair,
    treasury: 125000,
  });
  await db.collection("npps").insertMany([
    {
      _id: chair,
      countryId: "TER",
      name: "Fixture chair",
      party: "1",
      homeState: "FDV",
      retiredAt: null,
      funds: 1000,
      actions: 3,
    },
    {
      _id: candidate,
      countryId: "TER",
      name: "Fixture applicant",
      party: "1",
      homeState: "FDV",
      retiredAt: null,
      terenaPresidentialFacts: terenaOpeningPresidentialFacts({
        id: "NPC003",
        birth_date: "1980-04-07",
      }),
    },
    {
      _id: supporter,
      countryId: "TER",
      name: "Fixture civic supporter",
      party: "independent",
      homeState: "P01",
      retiredAt: null,
      funds: 500,
      actions: 2,
    },
  ]);
  await authorizeTerenaNominationContest(
    db,
    { electionId, partyId, actor: { kind: "npp", id: chair }, receiptId: new ObjectId() },
    now
  );
  const filed = await registerTerenaPresidentialFiling({
    db,
    electionId,
    actor: { kind: "npp", id: candidate },
    now,
  });
  if (!filed.allowed) throw new Error(filed.message);
  return { chair, candidate, supporter, candidateId: filed.insertedId, partyId, electionId };
}

function runCases(makeDb: () => Promise<Db>) {
  it("persists actual civic supporter registration without membership or resources", async () => {
    const db = await makeDb(),
      f = await seed(db);
    const input = {
      db,
      candidateId: f.candidateId,
      actor: { kind: "npp" as const, id: f.supporter },
      receiptId: new ObjectId(),
      now,
    };
    expect(
      await inspectTerenaNominationApplication({ db, candidateId: f.candidateId })
    ).toMatchObject({
      entryEligible: false,
      gaps: ["Actual native supporter registration is required"],
    });
    const result = await registerTerenaCivicSupporter(input);
    expect(result.applied).toBe(true);
    expect(result.registration).toMatchObject({
      identity: `npp:${f.supporter}`,
      provinceId: "P01",
      canonicalPartyId: "PARTY_CR",
    });
    expect(
      await inspectTerenaNominationApplication({ db, candidateId: f.candidateId })
    ).toMatchObject({ entryEligible: true });
    expect(await registerTerenaCivicSupporter(input)).toEqual({
      applied: false,
      registration: result.registration,
    });
    expect(await db.collection("npps").findOne({ _id: f.supporter })).toMatchObject({
      party: "independent",
      funds: 500,
      actions: 2,
      nominationSupportRevision: 1,
    });
    expect(await db.collection("electionCandidates").findOne({ _id: f.candidateId })).toMatchObject(
      {
        terenaNomination: {
          stage: "application",
          supporterRegistrations: { [`supporter:npp:${f.supporter}`]: result.registration },
        },
      }
    );
    await db.collection("npps").updateOne({ _id: f.supporter }, { $set: { homeState: "FDV" } });
    expect(
      await inspectTerenaNominationApplication({ db, candidateId: f.candidateId })
    ).toMatchObject({ entryEligible: false });
    await db.collection("npps").updateOne({ _id: f.supporter }, { $set: { homeState: "P01" } });
    await expect(
      registerTerenaCivicSupporter({ ...input, receiptId: new ObjectId() })
    ).rejects.toThrow("different native receipt");
    await expect(
      registerTerenaCivicSupporter({
        ...input,
        actor: { kind: "npp", id: f.candidate },
        receiptId: new ObjectId(),
      })
    ).rejects.toThrow("own civic supporter");
  });

  it("rolls back custody writes and records one concurrent registration", async () => {
    const db = await makeDb(),
      f = await seed(db);
    const input = {
      db,
      candidateId: f.candidateId,
      actor: { kind: "npp" as const, id: f.supporter },
      receiptId: new ObjectId(),
      now,
    };
    await expect(
      withSessionDb(db, async (tx) => {
        await registerTerenaCivicSupporter({ ...input, db: tx });
        throw new Error("supporter rollback");
      })
    ).rejects.toThrow("supporter rollback");
    expect(
      (await db.collection("npps").findOne({ _id: f.supporter }))?.nominationSupportRevision
    ).toBeUndefined();
    expect(
      (await db.collection("electionCandidates").findOne({ _id: f.candidateId }))?.terenaNomination
        .supporterRegistrations
    ).toBeUndefined();
    const results = await Promise.all([
      registerTerenaCivicSupporter(input),
      registerTerenaCivicSupporter(input),
    ]);
    expect(results.filter((r) => r.applied)).toHaveLength(1);
    await db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { isProcessing: true } });
    await expect(registerTerenaCivicSupporter(input)).rejects.toThrow("window is closed");
  });
}

describe("native civic supporter registration", () => {
  runCases(async () => {
    const { db } = createTransactionalMemoryDb();
    Object.assign(db, { databaseName: "lorsain-2-test-terena-continuity-civic-supporter-unit" });
    Object.assign(db.client, { options: { hosts: [{ host: "127.0.0.1" }] } });
    return db;
  });
});

describe.runIf(REAL_MONGO_ENABLED)("civic supporter registration on owned isolated MongoDB", () => {
  let fixture: IsolatedMongod | null = null;
  beforeAll(async () => {
    fixture = await startIsolatedMongod("terena-supporter-", { replicaSet: "supporter" });
    await fixture.client.db("admin").command({
      replSetInitiate: {
        _id: "supporter",
        members: [{ _id: 0, host: new URL(fixture.uri).host }],
      },
    });
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      if ((await fixture.client.db("admin").command({ hello: 1 })).isWritablePrimary) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("Owned supporter replica set did not elect a primary");
  }, 60_000);
  afterAll(async () => {
    await stopIsolatedMongod(fixture);
    fixture = null;
  }, 60_000);
  runCases(async () =>
    fixture!.client.db(
      `lorsain-2-test-terena-continuity-civic-supporter-${new ObjectId().toHexString().slice(-12)}`
    )
  );
});
