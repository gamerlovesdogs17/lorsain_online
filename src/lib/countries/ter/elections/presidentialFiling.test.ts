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
import { terenaOpeningId } from "../openingIds";

const now = new Date("2026-12-18T23:00:00Z");
async function seed(db: Db) {
  const actor = { kind: "npp" as const, id: terenaOpeningId("npp", "NPC003") };
  const chair = new ObjectId(),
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
    name: "Labour Party",
    chairId: null,
    chairNppId: chair,
    memberCount: 143,
    treasury: 125000,
  });
  await db.collection("npps").insertMany([
    { _id: chair, countryId: "TER", name: "Party chair", party: "1", retiredAt: null },
    {
      _id: actor.id,
      countryId: "TER",
      name: "Ana Mirev",
      party: "1",
      retiredAt: null,
      homeState: "P01",
      currentOffice: { type: "governor", state: "P01" },
      executiveTermsServed: { TER: 0 },
      terenaPresidentialFacts: terenaOpeningPresidentialFacts({
        id: "NPC003",
        birth_date: "1980-04-07",
      }),
      funds: 1000,
      actions: 3,
    },
  ]);
  return { actor, electionId, partyId, chair };
}

function runCases(makeDb: () => Promise<Db>) {
  async function authorize(db: Db, f: Awaited<ReturnType<typeof seed>>) {
    return authorizeTerenaNominationContest(
      db,
      {
        electionId: f.electionId,
        partyId: f.partyId,
        receiptId: new ObjectId(),
        actor: { kind: "npp", id: f.chair },
      },
      now
    );
  }
  it("requires actual party authority and files an application with a zero-funded native campaign", async () => {
    const db = await makeDb(),
      f = await seed(db);
    const input = { db, electionId: f.electionId, actor: f.actor, now };
    expect(await registerTerenaPresidentialFiling(input)).toMatchObject({ allowed: false });
    expect(await db.collection("electionCandidates").countDocuments()).toBe(0);
    const authorization = await authorize(db, f);
    const result = await registerTerenaPresidentialFiling(input);
    expect(result).toMatchObject({ allowed: true, applied: true });
    if (!result.allowed) throw new Error(result.message);
    const candidate = await db.collection("electionCandidates").findOne({ _id: result.insertedId });
    expect(candidate).toMatchObject({
      countryId: "TER",
      characterName: "Ana Mirev",
      party: "1",
      isNPP: true,
      nppId: f.actor.id,
      terenaNomination: {
        stage: "application",
        canonicalPartyId: "PARTY_LAB",
        authorityReceiptId: authorization.authorization.receiptId,
        ageOnPollDay: 48,
      },
    });
    const campaign = await db
      .collection("campaigns")
      .findOne({ electionId: f.electionId, candidateId: f.actor.id });
    expect(campaign).toMatchObject({
      funds: 0,
      actions: 0,
      totalFundsGenerated: 0,
      candidateIsNPP: true,
    });
    expect(await db.collection("npps").findOne({ _id: f.actor.id })).toMatchObject({
      funds: 1000,
      actions: 3,
      currentOffice: { type: "governor", state: "P01" },
    });
    expect(await registerTerenaPresidentialFiling(input)).toMatchObject({
      allowed: true,
      applied: false,
      insertedId: result.insertedId,
    });
    expect(await db.collection("campaigns").countDocuments()).toBe(1);
    expect(await db.collection("npps").countDocuments()).toBe(2);
  });
  it("refuses missing legal facts and a late, missing or processing nomination window", async () => {
    const db = await makeDb(),
      f = await seed(db);
    await authorize(db, f);
    const input = { db, electionId: f.electionId, actor: f.actor, now };
    await db
      .collection("npps")
      .updateOne({ _id: f.actor.id }, { $unset: { terenaPresidentialFacts: "" } });
    expect(await registerTerenaPresidentialFiling(input)).toMatchObject({ allowed: false });
    await db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 35 } });
    expect(await registerTerenaPresidentialFiling(input)).toMatchObject({
      allowed: false,
      message: expect.stringContaining("filing is closed"),
    });
    await db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 29, isProcessing: true } });
    expect(await registerTerenaPresidentialFiling(input)).toMatchObject({ allowed: false });
    await db
      .collection("elections")
      .updateOne({ _id: f.electionId }, { $unset: { primaryEndTurn: "" } });
    expect(await registerTerenaPresidentialFiling(input)).toMatchObject({ allowed: false });
    expect(await db.collection("electionCandidates").countDocuments()).toBe(0);
    expect(await db.collection("campaigns").countDocuments()).toBe(0);
  });
  it("rolls candidate, campaign and election fence back together and serializes duplicate filing", async () => {
    const db = await makeDb(),
      f = await seed(db);
    await authorize(db, f);
    const input = { db, electionId: f.electionId, actor: f.actor, now };
    await expect(
      withSessionDb(db, async (tx) => {
        expect(await registerTerenaPresidentialFiling({ ...input, db: tx })).toMatchObject({
          allowed: true,
        });
        throw new Error("filing rollback");
      })
    ).rejects.toThrow("filing rollback");
    expect(await db.collection("electionCandidates").countDocuments()).toBe(0);
    expect(await db.collection("campaigns").countDocuments()).toBe(0);
    expect(
      (await db.collection("elections").findOne({ _id: f.electionId }))?.primarySnapshotRevision
    ).toBeUndefined();
    const results = await Promise.all([
      registerTerenaPresidentialFiling(input),
      registerTerenaPresidentialFiling(input),
    ]);
    expect(results.filter((row) => row.allowed && row.applied)).toHaveLength(1);
    expect(await db.collection("electionCandidates").countDocuments()).toBe(1);
    expect(await db.collection("campaigns").countDocuments()).toBe(1);
  });
  it("requires explicit player facts and uses the same native application owner", async () => {
    const db = await makeDb(),
      f = await seed(db),
      player = new ObjectId();
    await authorize(db, f);
    await db.collection("characters").insertOne({
      _id: player,
      countryId: "TER",
      name: "Fictional fixture player",
      party: "1",
      careerHistory: [],
    });
    const input = {
      db,
      electionId: f.electionId,
      actor: { kind: "player" as const, id: player },
      now,
    };
    expect(await registerTerenaPresidentialFiling(input)).toMatchObject({ allowed: false });
    await db.collection("characters").updateOne(
      { _id: player },
      {
        $set: {
          terenaPresidentialFacts: {
            source: "explicit-fictional-fixture",
            birthDate: "1980-01-01",
            citizenship: "TER",
            residenceYearsLowerBound: 10,
            attestedAsOf: "2028-01-01",
            nationalOfficeDisqualifications: [],
          },
        },
      }
    );
    expect(await registerTerenaPresidentialFiling(input)).toMatchObject({
      allowed: true,
      applied: true,
    });
    expect(await db.collection("campaigns").findOne({ candidateId: player })).toMatchObject({
      candidateIsNPP: false,
      funds: 0,
    });
  });
}

describe("native Terena presidential filing transactions", () => {
  runCases(async () => {
    const { db } = createTransactionalMemoryDb();
    Object.assign(db, { databaseName: "lorsain-2-test-terena-continuity-filing-unit" });
    Object.assign(db.client, { options: { hosts: [{ host: "127.0.0.1" }] } });
    return db;
  });
});
describe.runIf(REAL_MONGO_ENABLED)("native filing on owned isolated replica set", () => {
  let fixture: IsolatedMongod | null = null;
  beforeAll(async () => {
    fixture = await startIsolatedMongod("terena-filing-", { replicaSet: "filing" });
    await fixture.client.db("admin").command({
      replSetInitiate: { _id: "filing", members: [{ _id: 0, host: new URL(fixture.uri).host }] },
    });
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      if ((await fixture.client.db("admin").command({ hello: 1 })).isWritablePrimary) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("Owned filing replica set did not elect a primary");
  }, 60000);
  afterAll(async () => {
    await stopIsolatedMongod(fixture);
    fixture = null;
  }, 60000);
  runCases(async () =>
    fixture!.client.db(
      `lorsain-2-test-terena-continuity-filing-${new ObjectId().toHexString().slice(-12)}`
    )
  );
});
