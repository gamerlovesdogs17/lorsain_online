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
import {
  authorizeTerenaNominationContest,
  loadTerenaNominationAuthorization,
} from "./nominationAuthorization";
import { buildTerenaPresidentialMandate } from "../rules/presidentialElection";
import canonicalParties from "../data/terena_parties.json";

const now = new Date("2026-12-18T23:00:00Z");

async function seed(db: Db) {
  const chair = new ObjectId(),
    partyId = new ObjectId(),
    electionId = new ObjectId();
  const name = canonicalParties.parties.find((row) => row.id === "PARTY_LAB")!.name;
  await db.collection("politicalParties").insertOne({
    _id: partyId,
    countryId: "TER",
    sequentialId: 1,
    name,
    chairId: null,
    chairNppId: chair,
    memberCount: 143,
    treasury: 125000,
    politicalStrength: 50,
    updatedAt: now,
  });
  await db
    .collection("npps")
    .insertOne({ _id: chair, countryId: "TER", party: "1", retiredAt: null });
  await db.collection("gameState").insertOne({
    _id: "current" as never,
    preset: "2028-default",
    startingYear: 2028,
    currentTurn: 29,
  });
  await db.collection("elections").insertOne({
    _id: electionId,
    countryId: "TER",
    electionType: "president",
    status: "upcoming",
    state: "TER",
    totalSeats: 1,
    terenaPresidentialMandate: buildTerenaPresidentialMandate("2028-10-14"),
  });
  return {
    electionId,
    partyId,
    receiptId: new ObjectId(),
    actor: { kind: "npp" as const, id: chair },
  };
}

function runCases(makeDb: () => Promise<Db>) {
  it("persists explicit native chair authority without changing members, resources or candidacies", async () => {
    const db = await makeDb(),
      input = await seed(db);
    const result = await authorizeTerenaNominationContest(db, input, now);
    expect(result.applied).toBe(true);
    const loaded = await loadTerenaNominationAuthorization(db, {
      electionId: input.electionId,
      nativePartyId: input.partyId,
      canonicalPartyId: "PARTY_LAB",
    });
    expect(loaded).toEqual(result.authorization);
    expect(loaded?.authorizedTurn).toBe(29);
    expect(loaded?.authorizedBy).toBe(`npp:${input.actor.id}`);
    const party = await db.collection("politicalParties").findOne({ _id: input.partyId });
    expect(party).toMatchObject({
      memberCount: 143,
      treasury: 125000,
      politicalStrength: 50,
      nominationAuthorizationRevision: 1,
    });
    expect(await db.collection("electionCandidates").countDocuments()).toBe(0);
    expect(await db.collection("npps").countDocuments()).toBe(1);
    expect(
      (await authorizeTerenaNominationContest(db, input, new Date(now.getTime() + 1000))).applied
    ).toBe(false);
    expect(
      (await db.collection("politicalParties").findOne({ _id: input.partyId }))
        ?.nominationAuthorizationRevision
    ).toBe(1);
  });
  it("permits one concurrent receipt and refuses a conflicting replacement", async () => {
    const db = await makeDb(),
      input = await seed(db);
    const results = await Promise.allSettled([
      authorizeTerenaNominationContest(db, input, now),
      authorizeTerenaNominationContest(db, { ...input, receiptId: new ObjectId() }, now),
    ]);
    expect(results.filter((row) => row.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((row) => row.status === "rejected")).toHaveLength(1);
    expect(
      (await db.collection("politicalParties").findOne({ _id: input.partyId }))
        ?.nominationAuthorizationRevision
    ).toBe(1);
  });
  it("accepts the real player chair and refuses crossed-party receipt scope", async () => {
    const db = await makeDb(),
      input = await seed(db),
      player = new ObjectId();
    await db.collection("characters").insertOne({ _id: player, countryId: "TER", party: "1" });
    await db
      .collection("politicalParties")
      .updateOne({ _id: input.partyId }, { $set: { chairId: player } });
    const result = await authorizeTerenaNominationContest(
      db,
      { ...input, actor: { kind: "player", id: player } },
      now
    );
    expect(result.authorization.authorizedBy).toBe(`player:${player}`);
    expect(
      await loadTerenaNominationAuthorization(db, {
        electionId: input.electionId,
        nativePartyId: input.partyId,
        canonicalPartyId: "PARTY_NU",
      })
    ).toBeUndefined();
    expect(
      await loadTerenaNominationAuthorization(db, {
        electionId: input.electionId,
        nativePartyId: new ObjectId(),
        canonicalPartyId: "PARTY_LAB",
      })
    ).toBeUndefined();
    await expect(authorizeTerenaNominationContest(db, input, now)).rejects.toThrow(
      "current party chair"
    );
  });
  it("rolls back the election receipt and party write together", async () => {
    const db = await makeDb(),
      input = await seed(db);
    await expect(
      withSessionDb(db, async (tx) => {
        await authorizeTerenaNominationContest(tx, input, now);
        throw new Error("fixture rollback");
      })
    ).rejects.toThrow("fixture rollback");
    expect(
      await loadTerenaNominationAuthorization(db, {
        electionId: input.electionId,
        nativePartyId: input.partyId,
        canonicalPartyId: "PARTY_LAB",
      })
    ).toBeUndefined();
    expect(
      (await db.collection("politicalParties").findOne({ _id: input.partyId }))
        ?.nominationAuthorizationRevision
    ).toBeUndefined();
  });
  it("refuses a retired, departed or replaced chair", async () => {
    const db = await makeDb(),
      input = await seed(db);
    await db.collection("npps").updateOne({ _id: input.actor.id }, { $set: { retiredAt: now } });
    await expect(authorizeTerenaNominationContest(db, input, now)).rejects.toThrow(
      "current party chair"
    );
    await db
      .collection("npps")
      .updateOne({ _id: input.actor.id }, { $set: { retiredAt: null, party: "2" } });
    await expect(authorizeTerenaNominationContest(db, input, now)).rejects.toThrow(
      "current party chair"
    );
    await db.collection("npps").updateOne({ _id: input.actor.id }, { $set: { party: "1" } });
    await db
      .collection("politicalParties")
      .updateOne({ _id: input.partyId }, { $set: { chairId: new ObjectId() } });
    await expect(authorizeTerenaNominationContest(db, input, now)).rejects.toThrow(
      "current party chair"
    );
  });
  it("refuses closed, foreign and retrospectively authorized contests", async () => {
    const db = await makeDb(),
      input = await seed(db);
    await db
      .collection("elections")
      .updateOne({ _id: input.electionId }, { $set: { status: "completed" } });
    await expect(authorizeTerenaNominationContest(db, input, now)).rejects.toThrow(
      "existing isolated native contest"
    );
    await db
      .collection("elections")
      .updateOne({ _id: input.electionId }, { $set: { status: "upcoming", countryId: "US" } });
    await expect(authorizeTerenaNominationContest(db, input, now)).rejects.toThrow(
      "existing isolated native contest"
    );
    await db
      .collection("elections")
      .updateOne({ _id: input.electionId }, { $set: { countryId: "TER" } });
    await db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 45 } });
    await expect(authorizeTerenaNominationContest(db, input, now)).rejects.toThrow(
      "prospective native custody"
    );
  });
}

describe("native nomination authority transactions", () => {
  runCases(async () => {
    const { db } = createTransactionalMemoryDb();
    Object.assign(db, { databaseName: "lorsain-2-test-terena-continuity-nomination-unit" });
    Object.assign(db.client, { options: { hosts: [{ host: "127.0.0.1" }] } });
    return db;
  });
});

describe.runIf(REAL_MONGO_ENABLED)("native nomination authority on owned isolated MongoDB", () => {
  let fixture: IsolatedMongod | null = null;
  beforeAll(async () => {
    fixture = await startIsolatedMongod("terena-nomination-", { replicaSet: "nomination" });
    await fixture.client.db("admin").command({
      replSetInitiate: {
        _id: "nomination",
        members: [{ _id: 0, host: new URL(fixture.uri).host }],
      },
    });
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      if ((await fixture.client.db("admin").command({ hello: 1 })).isWritablePrimary) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("Isolated nomination replica set did not elect a primary");
  }, 120000);
  afterAll(async () => {
    await stopIsolatedMongod(fixture);
    fixture = null;
  }, 120000);
  runCases(async () =>
    fixture!.client.db(
      `lorsain-2-test-terena-continuity-nomination-${new ObjectId().toHexString().slice(-12)}`
    )
  );
});
