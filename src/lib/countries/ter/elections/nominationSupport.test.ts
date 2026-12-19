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
import { recordTerenaNominationSupport } from "./nominationSupport";
import { inspectTerenaNominationApplication } from "./nominationApplication";
import canonicalParties from "../data/terena_parties.json";

const now = new Date("2026-12-19T06:00:00Z");
async function seed(db: Db, canonicalPartyId = "PARTY_LAB") {
  const party = canonicalParties.parties.find((p) => p.id === canonicalPartyId)!;
  const chair = new ObjectId(),
    candidate = new ObjectId(),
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
      retiredAt: null,
      funds: 1000,
      actions: 3,
    },
    {
      _id: candidate,
      countryId: "TER",
      name: "Fixture applicant",
      party: "1",
      retiredAt: null,
      terenaPresidentialFacts: terenaOpeningPresidentialFacts({
        id: "NPC003",
        birth_date: "1980-04-07",
      }),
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
  return { chair, candidate, candidateId: filed.insertedId, partyId, electionId };
}

function runCases(makeDb: () => Promise<Db>) {
  it("persists actual additional-member support without resources or automatic qualification", async () => {
    const db = await makeDb(),
      f = await seed(db);
    const input = {
      db,
      candidateId: f.candidateId,
      actor: { kind: "npp" as const, id: f.chair },
      kind: "member" as const,
      receiptId: new ObjectId(),
      now,
    };
    const result = await recordTerenaNominationSupport(input);
    expect(result.applied).toBe(true);
    expect(
      await inspectTerenaNominationApplication({ db, candidateId: f.candidateId })
    ).toMatchObject({
      entryEligible: true,
      evidence: { memberNominations: [{ identity: `npp:${f.chair}`, activeMember: true }] },
    });
    expect(await recordTerenaNominationSupport(input)).toEqual({
      applied: false,
      receipt: result.receipt,
    });
    expect(await db.collection("npps").findOne({ _id: f.chair })).toMatchObject({
      funds: 1000,
      actions: 3,
      nominationSupportRevision: 1,
    });
    expect(await db.collection("electionCandidates").findOne({ _id: f.candidateId })).toMatchObject(
      {
        terenaNomination: {
          stage: "application",
          support: { [`member:npp:${f.chair}`]: result.receipt },
        },
      }
    );
    expect(await db.collection("campaigns").countDocuments()).toBe(1);
    await db
      .collection("npps")
      .updateOne({ _id: f.candidate }, { $set: { executiveTermsServed: { TER: 2 } } });
    expect(
      await inspectTerenaNominationApplication({ db, candidateId: f.candidateId })
    ).toMatchObject({
      entryEligible: false,
      gaps: expect.arrayContaining(["The elected presidential term limit is reached"]),
    });
    await db
      .collection("npps")
      .updateOne({ _id: f.candidate }, { $set: { executiveTermsServed: { TER: 0 } } });
    await expect(
      recordTerenaNominationSupport({ ...input, receiptId: new ObjectId() })
    ).rejects.toThrow("different native receipt");
    await expect(
      recordTerenaNominationSupport({
        ...input,
        actor: { kind: "npp", id: f.candidate },
        receiptId: new ObjectId(),
      })
    ).rejects.toThrow("additional member");
    await db.collection("npps").updateOne({ _id: f.chair }, { $set: { party: "2" } });
    expect(
      await inspectTerenaNominationApplication({ db, candidateId: f.candidateId })
    ).toMatchObject({
      entryEligible: false,
      evidence: { memberNominations: [] },
    });
    await expect(recordTerenaNominationSupport(input)).rejects.toThrow("current membership");
    await db
      .collection("elections")
      .updateOne({ _id: f.electionId }, { $set: { state: "foreign" } });
    await expect(
      inspectTerenaNominationApplication({ db, candidateId: f.candidateId })
    ).rejects.toThrow("exact native presidential scope");
  });

  it("requires a real caucus mandate and permits an explicitly recorded candidate endorsement", async () => {
    const db = await makeDb(),
      f = await seed(db, "PARTY_NU");
    const input = {
      db,
      candidateId: f.candidateId,
      actor: { kind: "npp" as const, id: f.candidate },
      kind: "caucus" as const,
      receiptId: new ObjectId(),
      now,
    };
    await expect(recordTerenaNominationSupport(input)).rejects.toThrow("Assembly mandate");
    const officeId = new ObjectId();
    await db.collection("electedOfficials").insertOne({
      _id: officeId,
      countryId: "TER",
      officeType: "terAssembly",
      party: "1",
      isNPP: true,
      nppId: f.candidate,
      characterId: null,
      seatsHeld: 1,
    });
    expect(await recordTerenaNominationSupport(input)).toMatchObject({
      applied: true,
      receipt: { kind: "caucus", identity: `npp:${f.candidate}` },
    });
    expect(
      await inspectTerenaNominationApplication({ db, candidateId: f.candidateId })
    ).toMatchObject({
      entryEligible: true,
      evidence: { caucusSize: 1, caucusEndorsements: [{ identity: `npp:${f.candidate}` }] },
    });
    expect(await db.collection("electedOfficials").findOne({ _id: officeId })).toMatchObject({
      seatsHeld: 1,
      directiveRevision: 1,
    });
  });

  it("requires independent regional office authority and preserves vacant-chair vice-chair authority", async () => {
    const db = await makeDb(),
      f = await seed(db, "PARTY_PM"),
      player = new ObjectId();
    await db
      .collection("characters")
      .insertOne({ _id: player, countryId: "TER", party: "1", name: "Fixture regional officer" });
    await db.collection("statePartyOrg").insertOne({
      _id: "TER:FDV:1" as never,
      countryId: "TER",
      partyId: "1",
      stateId: "FDV",
      chairId: f.chair,
      viceChairId: player,
      politicalStrength: 20,
      treasury: 4000,
    });
    const input = {
      db,
      candidateId: f.candidateId,
      actor: { kind: "player" as const, id: player },
      kind: "provincial" as const,
      provinceId: "FDV",
      receiptId: new ObjectId(),
      now,
    };
    await expect(recordTerenaNominationSupport(input)).rejects.toThrow("organization authority");
    await db
      .collection("statePartyOrg")
      .updateOne({ _id: "TER:FDV:1" as never }, { $set: { chairId: null } });
    expect(await recordTerenaNominationSupport(input)).toMatchObject({
      applied: true,
      receipt: { organizationId: "TER:FDV:1", provinceId: "FDV" },
    });
    expect(
      await db.collection("statePartyOrg").findOne({ _id: "TER:FDV:1" as never })
    ).toMatchObject({ politicalStrength: 20, treasury: 4000, nominationSupportRevision: 1 });
    expect(await db.collection("characters").findOne({ _id: player })).toMatchObject({
      nominationSupportRevision: 1,
    });
    expect(
      await inspectTerenaNominationApplication({ db, candidateId: f.candidateId })
    ).toMatchObject({
      entryEligible: false,
      gaps: ["Four distinct native provincial organizations must endorse"],
      evidence: { provincialEndorsements: [{ organizationId: "TER:FDV:1", provinceId: "FDV" }] },
    });
    await expect(
      recordTerenaNominationSupport({ ...input, provinceId: "UNKNOWN" })
    ).rejects.toThrow("organization authority");
  });

  it("rolls back all custody writes and records one concurrent support receipt", async () => {
    const db = await makeDb(),
      f = await seed(db);
    const input = {
      db,
      candidateId: f.candidateId,
      actor: { kind: "npp" as const, id: f.chair },
      kind: "member" as const,
      receiptId: new ObjectId(),
      now,
    };
    await expect(
      withSessionDb(db, async (tx) => {
        await recordTerenaNominationSupport({ ...input, db: tx });
        throw new Error("support rollback");
      })
    ).rejects.toThrow("support rollback");
    expect(
      (await db.collection("npps").findOne({ _id: f.chair }))?.nominationSupportRevision
    ).toBeUndefined();
    expect(
      (await db.collection("elections").findOne({ _id: f.electionId }))?.primarySnapshotRevision
    ).toBe(1);
    expect(
      (await db.collection("politicalParties").findOne({ _id: f.partyId }))
        ?.nominationAuthorizationRevision
    ).toBe(1);
    expect(
      (await db.collection("electionCandidates").findOne({ _id: f.candidateId }))?.terenaNomination
        .support
    ).toBeUndefined();
    const results = await Promise.all([
      recordTerenaNominationSupport(input),
      recordTerenaNominationSupport(input),
    ]);
    expect(results.filter((r) => r.applied)).toHaveLength(1);
    expect((await db.collection("npps").findOne({ _id: f.chair }))?.nominationSupportRevision).toBe(
      1
    );
    await db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { isProcessing: true } });
    await expect(recordTerenaNominationSupport(input)).rejects.toThrow("window is closed");
  });
}

describe("native nomination support", () => {
  runCases(async () => {
    const { db } = createTransactionalMemoryDb();
    Object.assign(db, { databaseName: "lorsain-2-test-terena-continuity-support-unit" });
    Object.assign(db.client, { options: { hosts: [{ host: "127.0.0.1" }] } });
    return db;
  });
});

describe.runIf(REAL_MONGO_ENABLED)("nomination support on owned isolated MongoDB", () => {
  let fixture: IsolatedMongod | null = null;
  beforeAll(async () => {
    fixture = await startIsolatedMongod("terena-support-", { replicaSet: "support" });
    await fixture.client.db("admin").command({
      replSetInitiate: { _id: "support", members: [{ _id: 0, host: new URL(fixture.uri).host }] },
    });
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      if ((await fixture.client.db("admin").command({ hello: 1 })).isWritablePrimary) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("Owned support replica set did not elect a primary");
  }, 60_000);
  afterAll(async () => {
    await stopIsolatedMongod(fixture);
    fixture = null;
  }, 60_000);
  runCases(async () =>
    fixture!.client.db(
      `lorsain-2-test-terena-continuity-support-${new ObjectId().toHexString().slice(-12)}`
    )
  );
});
