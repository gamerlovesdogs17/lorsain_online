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
import {
  castTerenaNominationBallot,
  certifyTerenaNomination,
  freezeTerenaNominationRoll,
} from "./nominationRolls";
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
    cycle: 1,
    electionYear: 2028,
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
  await registerTerenaCivicSupporter({
    db,
    candidateId: filed.insertedId,
    actor: { kind: "npp", id: supporter },
    receiptId: new ObjectId(),
    now,
  });
  return { chair, candidate, supporter, candidateId: filed.insertedId, partyId, electionId };
}

function runCases(makeDb: () => Promise<Db>) {
  async function closed(db: Db) {
    const f = await seed(db);
    await db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 35 } });
    return f;
  }

  it("freezes, ballots and certifies one native nominee with immutable replay", async () => {
    const db = await makeDb(),
      f = await closed(db);
    const contest = { db, electionId: f.electionId, partyId: f.partyId, now };
    await expect(
      castTerenaNominationBallot({
        ...contest,
        actor: { kind: "npp", id: f.supporter },
        receiptId: new ObjectId(),
        preferences: [`npp:${f.candidate}`],
      })
    ).rejects.toThrow("frozen native contest roll");
    const frozen = await freezeTerenaNominationRoll({
      ...contest,
      receiptId: new ObjectId(),
    });
    expect(frozen.applied).toBe(true);
    expect(frozen.frozenRoll.kind).toBe("supporter");
    expect(frozen.frozenRoll.candidates).toEqual([`npp:${f.candidate}`]);
    expect(frozen.frozenRoll.voters.map((row) => row.identity)).toEqual([`npp:${f.supporter}`]);
    expect(
      (
        await freezeTerenaNominationRoll({
          ...contest,
          receiptId: new ObjectId(frozen.frozenRoll.receiptId),
        })
      ).applied
    ).toBe(false);
    await expect(
      freezeTerenaNominationRoll({ ...contest, receiptId: new ObjectId() })
    ).rejects.toThrow("different frozen roll");
    await expect(
      castTerenaNominationBallot({
        ...contest,
        actor: { kind: "npp", id: f.chair },
        receiptId: new ObjectId(),
        preferences: [`npp:${f.candidate}`],
      })
    ).rejects.toThrow("outside the frozen eligible roll");
    const ballotInput = {
      ...contest,
      actor: { kind: "npp" as const, id: f.supporter },
      receiptId: new ObjectId(),
      preferences: [`npp:${f.candidate}`],
    };
    const cast = await castTerenaNominationBallot(ballotInput);
    expect(cast.applied).toBe(true);
    expect(cast.ballot.preferences).toEqual([`npp:${f.candidate}`]);
    expect(await castTerenaNominationBallot(ballotInput)).toEqual({
      applied: false,
      ballot: cast.ballot,
    });
    await expect(
      castTerenaNominationBallot({ ...ballotInput, receiptId: new ObjectId() })
    ).rejects.toThrow("different nomination ballot");
    const certified = await certifyTerenaNomination({
      ...contest,
      receiptId: new ObjectId(),
    });
    expect(certified.applied).toBe(true);
    expect(certified.certification).toMatchObject({
      nomineeIdentity: `npp:${f.candidate}`,
      nomineeCandidateId: f.candidateId.toHexString(),
      count: { eligibleVoters: 1, abstentions: 0, ballotsCast: 1 },
    });
    expect(
      (
        await certifyTerenaNomination({
          ...contest,
          receiptId: new ObjectId(certified.certification.receiptId),
        })
      ).applied
    ).toBe(false);
    await expect(
      certifyTerenaNomination({ ...contest, receiptId: new ObjectId() })
    ).rejects.toThrow("different certification");
    expect((await db.collection("politicalParties").findOne({ _id: f.partyId }))?.treasury).toBe(
      125000
    );
    expect(await db.collection("npps").findOne({ _id: f.supporter })).toMatchObject({
      funds: 500,
      actions: 2,
    });
  });

  it("requires a closed filing window and actual ballots, and rolls back custody", async () => {
    const db = await makeDb(),
      f = await seed(db);
    const contest = { db, electionId: f.electionId, partyId: f.partyId, now };
    await expect(
      freezeTerenaNominationRoll({ ...contest, receiptId: new ObjectId() })
    ).rejects.toThrow("closed filing window");
    await db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 35 } });
    await expect(
      withSessionDb(db, async (tx) => {
        await freezeTerenaNominationRoll({ ...contest, db: tx, receiptId: new ObjectId() });
        throw new Error("freeze rollback");
      })
    ).rejects.toThrow("freeze rollback");
    expect(
      (await db.collection("elections").findOne({ _id: f.electionId }))
        ?.terenaNominationAuthorizations[f.partyId.toHexString()]?.frozenRoll
    ).toBeUndefined();
    const frozen = await freezeTerenaNominationRoll({ ...contest, receiptId: new ObjectId() });
    expect(frozen.applied).toBe(true);
    const winner = await freezeTerenaNominationRoll({
      ...contest,
      receiptId: new ObjectId(frozen.frozenRoll.receiptId),
    });
    expect(winner.applied).toBe(false);
    await expect(
      certifyTerenaNomination({ ...contest, receiptId: new ObjectId() })
    ).rejects.toThrow("actual ballots");
    await expect(
      withSessionDb(db, async (tx) => {
        await castTerenaNominationBallot({
          ...contest,
          db: tx,
          actor: { kind: "npp", id: f.supporter },
          receiptId: new ObjectId(),
          preferences: [`npp:${f.candidate}`],
        });
        throw new Error("ballot rollback");
      })
    ).rejects.toThrow("ballot rollback");
    expect(
      (await db.collection("npps").findOne({ _id: f.supporter }))?.nominationSupportRevision
    ).toBe(1);
    await db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { isProcessing: true } });
    await expect(
      castTerenaNominationBallot({
        ...contest,
        actor: { kind: "npp", id: f.supporter },
        receiptId: new ObjectId(),
        preferences: [`npp:${f.candidate}`],
      })
    ).rejects.toThrow("processing");
  });

  it("records one winner under concurrent freeze and ballot attempts", async () => {
    const db = await makeDb(),
      f = await closed(db);
    const contest = { db, electionId: f.electionId, partyId: f.partyId, now };
    const freezeInput = { ...contest, receiptId: new ObjectId() };
    const freezeResults = await Promise.all([
      freezeTerenaNominationRoll(freezeInput),
      freezeTerenaNominationRoll(freezeInput),
    ]);
    expect(freezeResults.filter((row) => row.applied)).toHaveLength(1);
    const ballotInput = {
      ...contest,
      actor: { kind: "npp" as const, id: f.supporter },
      receiptId: new ObjectId(),
      preferences: [`npp:${f.candidate}`],
    };
    const ballotResults = await Promise.all([
      castTerenaNominationBallot(ballotInput),
      castTerenaNominationBallot(ballotInput),
    ]);
    expect(ballotResults.filter((row) => row.applied)).toHaveLength(1);
  });
}

describe("native nomination rolls and certification", () => {
  runCases(async () => {
    const { db } = createTransactionalMemoryDb();
    Object.assign(db, { databaseName: "lorsain-2-test-terena-continuity-nomination-rolls-unit" });
    Object.assign(db.client, { options: { hosts: [{ host: "127.0.0.1" }] } });
    return db;
  });
});

describe.runIf(REAL_MONGO_ENABLED)("nomination rolls on owned isolated MongoDB", () => {
  let fixture: IsolatedMongod | null = null;
  beforeAll(async () => {
    fixture = await startIsolatedMongod("terena-rolls-", { replicaSet: "rolls" });
    await fixture.client.db("admin").command({
      replSetInitiate: {
        _id: "rolls",
        members: [{ _id: 0, host: new URL(fixture.uri).host }],
      },
    });
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      if ((await fixture.client.db("admin").command({ hello: 1 })).isWritablePrimary) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("Owned rolls replica set did not elect a primary");
  }, 60_000);
  afterAll(async () => {
    await stopIsolatedMongod(fixture);
    fixture = null;
  }, 60_000);
  runCases(async () =>
    fixture!.client.db(
      `lorsain-2-test-terena-continuity-nomination-rolls-${new ObjectId().toHexString().slice(-12)}`
    )
  );
});
