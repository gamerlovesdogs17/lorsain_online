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
  appointTerenaNominationDelegates,
} from "./nominationAuthorization";
import { buildTerenaPresidentialMandate } from "../rules/presidentialElection";
import canonicalParties from "../data/terena_parties.json";
import figures from "../data/terena_starting_figures.json";
import { terenaOpeningId } from "../openingIds";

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
  async function delegates(db: Db, canonicalPartyId = "PARTY_LAB") {
    const input = await seed(db);
    await db.collection("politicalParties").updateOne(
      { _id: input.partyId },
      {
        $set: {
          name: canonicalParties.parties.find((row) => row.id === canonicalPartyId)!.name,
        },
      }
    );
    const figure = figures.figures.find(
      (row) => row.party_id === "PARTY_LAB" && row.background === "unions"
    )!;
    const id = terenaOpeningId("npp", figure.id);
    await db.collection("npps").insertOne({
      _id: id,
      countryId: "TER",
      party: "1",
      homeState: figure.home_province_id,
      terenaBackground: figure.background,
      retiredAt: null,
    });
    return {
      input,
      appointment: {
        ...input,
        receiptId: new ObjectId(),
        delegates: [{ kind: "npp" as const, id }],
      },
      provinceId: figure.home_province_id,
    };
  }
  it("records union appointments only after explicit contest authority and preserves finite people", async () => {
    const db = await makeDb(),
      f = await delegates(db);
    await expect(appointTerenaNominationDelegates(db, f.appointment, now)).rejects.toThrow(
      "explicitly authorized"
    );
    const original = await authorizeTerenaNominationContest(db, f.input, now);
    const result = await appointTerenaNominationDelegates(db, f.appointment, now);
    expect(result.applied).toBe(true);
    expect(result.delegateRoll.kind).toBe("union");
    expect(result.delegateRoll.contestReceiptId).toBe(original.authorization.receiptId);
    expect(result.delegateRoll.delegates).toEqual([
      { identity: `npp:${f.appointment.delegates[0]!.id}`, provinceId: f.provinceId },
    ]);
    expect((await appointTerenaNominationDelegates(db, f.appointment, now)).applied).toBe(false);
    expect(await db.collection("npps").countDocuments()).toBe(2);
    expect(await db.collection("electionCandidates").countDocuments()).toBe(0);
    expect(await db.collection("politicalParties").findOne({ _id: f.input.partyId })).toMatchObject(
      {
        memberCount: 143,
        treasury: 125000,
        politicalStrength: 50,
        nominationAuthorizationRevision: 2,
      }
    );
  });
  it("refuses duplicate, retired and noncanonical union delegates", async () => {
    const db = await makeDb(),
      f = await delegates(db);
    await authorizeTerenaNominationContest(db, f.input, now);
    await expect(
      appointTerenaNominationDelegates(
        db,
        { ...f.appointment, delegates: [...f.appointment.delegates, ...f.appointment.delegates] },
        now
      )
    ).rejects.toThrow("distinct actual member identities");
    await db
      .collection("npps")
      .updateOne({ _id: f.appointment.delegates[0]!.id }, { $set: { retiredAt: now } });
    await expect(appointTerenaNominationDelegates(db, f.appointment, now)).rejects.toThrow(
      "active native party member"
    );
    const other = new ObjectId();
    await db.collection("npps").insertOne({
      _id: other,
      countryId: "TER",
      party: "1",
      homeState: f.provinceId,
      retiredAt: null,
    });
    await expect(
      appointTerenaNominationDelegates(
        db,
        { ...f.appointment, delegates: [{ kind: "npp", id: other }] },
        now
      )
    ).rejects.toThrow("canonical union background");
  });
  it("rolls back appointments and admits one concurrent conflicting delegate receipt", async () => {
    const db = await makeDb(),
      f = await delegates(db);
    await authorizeTerenaNominationContest(db, f.input, now);
    await expect(
      withSessionDb(db, async (tx) => {
        await appointTerenaNominationDelegates(tx, f.appointment, now);
        throw new Error("delegate rollback");
      })
    ).rejects.toThrow("delegate rollback");
    const scope = {
      electionId: f.input.electionId,
      nativePartyId: f.input.partyId,
      canonicalPartyId: "PARTY_LAB",
    };
    expect((await loadTerenaNominationAuthorization(db, scope))?.delegateRoll).toBeUndefined();
    const outcomes = await Promise.allSettled([
      appointTerenaNominationDelegates(db, f.appointment, now),
      appointTerenaNominationDelegates(db, { ...f.appointment, receiptId: new ObjectId() }, now),
    ]);
    expect(outcomes.filter((row) => row.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter((row) => row.status === "rejected")).toHaveLength(1);
    expect(
      (await db.collection("politicalParties").findOne({ _id: f.input.partyId }))
        ?.nominationAuthorizationRevision
    ).toBe(2);
  });
  it("uses actual convention members and requires native provincial organization", async () => {
    const db = await makeDb(),
      f = await delegates(db, "PARTY_RL");
    await authorizeTerenaNominationContest(db, f.input, now);
    await expect(appointTerenaNominationDelegates(db, f.appointment, now)).rejects.toThrow(
      "existing native party organization"
    );
    await db.collection("statePartyOrg").insertOne({
      _id: `${f.provinceId}_1` as never,
      countryId: "TER",
      partyId: "1",
      stateId: f.provinceId,
    });
    expect((await appointTerenaNominationDelegates(db, f.appointment, now)).delegateRoll.kind).toBe(
      "provincial"
    );
    const greenDb = await makeDb(),
      green = await delegates(greenDb, "PARTY_GRN");
    await authorizeTerenaNominationContest(greenDb, green.input, now);
    expect(
      (await appointTerenaNominationDelegates(greenDb, green.appointment, now)).delegateRoll.kind
    ).toBe("convention");
  });
  it("allows a legitimate successor chair to appoint against the retained contest authority", async () => {
    const db = await makeDb(),
      f = await delegates(db),
      player = new ObjectId();
    const original = await authorizeTerenaNominationContest(db, f.input, now);
    await db.collection("characters").insertOne({ _id: player, countryId: "TER", party: "1" });
    await db
      .collection("politicalParties")
      .updateOne({ _id: f.input.partyId }, { $set: { chairId: player } });
    const result = await appointTerenaNominationDelegates(
      db,
      { ...f.appointment, actor: { kind: "player", id: player } },
      now
    );
    expect(result.delegateRoll.authorizedBy).toBe(`player:${player}`);
    expect(result.delegateRoll.contestReceiptId).toBe(original.authorization.receiptId);
  });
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
  it("preserves acting vice-chair authority only when both chair references are vacant", async () => {
    const db = await makeDb(),
      input = await seed(db),
      vice = new ObjectId();
    await db.collection("characters").insertOne({ _id: vice, countryId: "TER", party: "1" });
    await db
      .collection("politicalParties")
      .updateOne({ _id: input.partyId }, { $set: { viceChairId: vice } });
    const request = { ...input, actor: { kind: "player" as const, id: vice } };
    await expect(authorizeTerenaNominationContest(db, request, now)).rejects.toThrow(
      "current party chair"
    );
    await db
      .collection("politicalParties")
      .updateOne({ _id: input.partyId }, { $set: { chairNppId: null } });
    expect(
      (await authorizeTerenaNominationContest(db, request, now)).authorization.authorizedBy
    ).toBe(`player:${vice}`);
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
  it("records pre-freeze delegate replacement history after a delegate retires", async () => {
    const db = await makeDb(),
      f = await delegates(db);
    await authorizeTerenaNominationContest(db, f.input, now);
    const first = await appointTerenaNominationDelegates(db, f.appointment, now);
    const replacement = new ObjectId();
    await db.collection("npps").insertOne({
      _id: replacement,
      countryId: "TER",
      party: "1",
      homeState: f.provinceId,
      terenaBackground: "unions",
      retiredAt: null,
    });
    await db
      .collection("npps")
      .updateOne({ _id: f.appointment.delegates[0]!.id }, { $set: { retiredAt: now } });
    const second = await appointTerenaNominationDelegates(
      db,
      {
        ...f.appointment,
        receiptId: new ObjectId(),
        delegates: [{ kind: "npp", id: replacement }],
      },
      now
    );
    expect(second.applied).toBe(true);
    expect(second.replaced).toBe(true);
    expect(second.delegateRoll.delegates).toEqual([
      { identity: `npp:${replacement}`, provinceId: f.provinceId },
    ]);
    const loaded = await loadTerenaNominationAuthorization(db, {
      electionId: f.input.electionId,
      nativePartyId: f.input.partyId,
      canonicalPartyId: "PARTY_LAB",
    });
    expect(loaded?.delegateRollHistory?.[0]).toEqual(first.delegateRoll);
    expect(loaded?.delegateRoll).toEqual(second.delegateRoll);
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
