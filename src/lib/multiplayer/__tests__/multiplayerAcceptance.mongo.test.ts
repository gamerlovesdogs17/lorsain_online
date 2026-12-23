/**
 * Stage 8 multiplayer acceptance on an isolated real MongoDB replica set.
 *
 * Runs only with AHD_TEST_REAL_MONGO=1. Session authentication is mocked at
 * requireAuth/requireBasicAuth, but every route below still runs its real
 * server-side authorization, validation, transaction and Mongo persistence
 * logic against an isolated loopback database. Two or more human characters
 * and NPP actors share the same world records.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MongoClient, ObjectId, type Db } from "mongodb";
import {
  REAL_MONGO_ENABLED,
  startIsolatedMongod,
  stopIsolatedMongod,
  type IsolatedMongod,
} from "@/lib/test-utils/realMongoFixture";
import { initializeLocalReplicaSet } from "@/lib/singleplayer/prepareManagedMongo";
import { getCabinetPositions } from "@/lib/constants/cabinetPositions";
import { nppActionLane } from "@/lib/nppAutonomy/v6/rules/actionCadence";
import { processTerenaPoliticalActivity } from "@/lib/countries/ter/politics/activity";
import { settlePendingTreasuryTransaction } from "@/lib/parties/settlePendingTreasuryTransaction";
import type { PoliticalParty } from "@/lib/db/types/party";
import type { PendingTreasuryTransaction } from "@/lib/db/types/pendingTreasuryTransaction";
import type { NPPRelationship } from "@/lib/db/types/nppInfluence";

const mocks = vi.hoisted(() => ({
  db: null as Db | null,
  client: null as MongoClient | null,
  auth: null as Record<string, unknown> | null,
}));

vi.mock("@/lib/mongodb", () => ({
  getDb: async () => mocks.db,
  getMongoClient: async () => mocks.client,
}));
vi.mock("@/lib/api/requireAuth", () => {
  const result = async () => {
    if (!mocks.auth) throw new Error("Test auth was not set");
    if (mocks.auth.__denied) {
      return { ok: false, response: new Response("Unauthorized", { status: 401 }) };
    }
    return { ok: true, user: mocks.auth };
  };
  return {
    requireBasicAuth: result,
    requireAuth: result,
    requireAuthWithCharacter: result,
  };
});
vi.mock("@/lib/analytics/serverPosthog", () => ({ flushServerPosthog: async () => {} }));

import { POST as voteNationalParty } from "@/app/api/country/[code]/parties/[id]/election/vote/route";
import { POST as voteCaucusChair } from "@/app/api/country/[code]/parties/[id]/caucuses/[slug]/election/vote/route";
import { DELETE as removeCaucusMember } from "@/app/api/country/[code]/parties/[id]/caucuses/[slug]/members/[memberId]/route";
import { POST as directAction } from "@/app/api/npps/[id]/direct-action/route";
import { POST as billAction } from "@/app/api/congress/bills/[id]/route";
import { POST as appointActingCabinet } from "@/app/api/country/[code]/executive/cabinet/acting/route";

const suite = REAL_MONGO_ENABLED ? describe : describe.skip;
const TURN = 100;
const NOW = new Date();

function id(): ObjectId {
  return new ObjectId();
}

function authFor(character: Record<string, any>, extra: Record<string, unknown> = {}) {
  return {
    userId: character.userId.toString(),
    username: character.name.toLowerCase().replace(/\s+/g, "_"),
    email: `${character.name.toLowerCase().replace(/\s+/g, "_")}@example.test`,
    role: "user",
    isAdmin: false,
    isModerator: false,
    isBanned: false,
    hasCharacter: true,
    character,
    ...extra,
  };
}

function as(character: Record<string, any>, extra: Record<string, unknown> = {}) {
  mocks.auth = authFor(character, extra);
}

function human(
  name: string,
  party: string,
  overrides: Record<string, unknown> = {}
): Record<string, any> {
  const userId = id();
  const doc = {
    _id: id(),
    userId,
    name,
    party,
    countryId: "TER",
    homeState: "FDV",
    policies: { economic: 0, social: 0 },
    actions: 30,
    funds: 100_000,
    currentOffice: null,
    factionId: null,
    createdAt: new Date(NOW.getTime() - 30 * 24 * 3600_000),
    partyJoinedAt: new Date(NOW.getTime() - 30 * 24 * 3600_000),
    ...overrides,
  };
  return doc;
}

function nppInLane(
  name: string,
  party: string,
  lane: number,
  overrides: Record<string, unknown> = {}
) {
  let nppId = id();
  while (nppActionLane(nppId) !== lane) nppId = id();
  return {
    _id: nppId,
    name,
    countryId: "TER",
    party,
    homeState: "FDV",
    policies: { economic: -2, social: -1 },
    personality: { ambition: 20, loyalty: 50, stubbornness: 50 },
    politicalInfluence: 50,
    favorability: 50,
    actionPoints: 3,
    currentOffice: null,
    factionId: null,
    retiredAt: null,
    isTechnocrat: false,
    ...overrides,
  };
}

function partyDoc(seq: number, name: string, canonicalPartyId: string, overrides = {}) {
  return {
    _id: id(),
    sequentialId: seq,
    name,
    countryId: "TER",
    canonicalPartyId,
    chairId: null,
    chairNppId: null,
    viceChairId: null,
    treasurerId: null,
    treasury: 0,
    memberCount: 0,
    isDefunct: false,
    membershipMode: "open",
    ...overrides,
  };
}

async function seedBase(db: Db) {
  await db.collection("gameConfig").insertOne({
    _id: "default" as never,
    forexEnabled: false,
  });
  await db.collection("gameState").insertOne({
    _id: "current" as never,
    currentTurn: TURN,
    currentYear: 2030,
    startingYear: 2028,
    lastTurnProcessed: NOW,
    isActive: true,
    preset: "2028-default",
  });
}

suite("multiplayer and security acceptance (isolated loopback replica set)", () => {
  let fixture: IsolatedMongod;

  beforeAll(async () => {
    fixture = await startIsolatedMongod("ahd-multiplayer-accept-", { replicaSet: "ahd-local" });
    await initializeLocalReplicaSet(fixture.client.db("admin").admin(), new URL(fixture.uri).host);
    mocks.db = fixture.db;
    mocks.client = fixture.client;
  }, 120_000);

  afterAll(async () => {
    if (fixture) await stopIsolatedMongod(fixture);
  }, 60_000);

  beforeEach(async () => {
    mocks.auth = null;
    await fixture.db.dropDatabase();
    await seedBase(fixture.db);
  });

  it("runs contested human/NPP party leadership voting with server-side eligibility and one ballot per voter", async () => {
    const db = fixture.db;
    const party = partyDoc(1, "Labour Party", "PARTY_LAB");
    const otherParty = partyDoc(2, "National Union", "PARTY_NU");
    await db.collection("politicalParties").insertMany([party, otherParty]);

    const alice = human("Alice", "1", { policies: { economic: -2, social: -1 } });
    const bob = human("Bob", "1", { policies: { economic: 2, social: 2 } });
    const carol = human("Carol", "2");
    const dave = human("Dave", "1");
    await db.collection("characters").insertMany([alice, bob, carol, dave]);
    await db
      .collection("users")
      .insertMany([{ _id: alice.userId, createdAt: new Date(NOW.getTime() - 10 * 24 * 3600_000) }]);
    await db
      .collection("politicalParties")
      .updateOne({ _id: party._id }, { $set: { chairId: alice._id } });

    const electionId = id();
    await db.collection("nationalPartyElections").insertOne({
      _id: electionId,
      partyId: "1",
      countryId: "TER",
      position: "chair",
      status: "voting",
      startTime: new Date(NOW.getTime() - 3600_000),
      endTime: new Date(NOW.getTime() + 48 * 3600_000),
      startTurn: TURN - 5,
      endTurn: TURN + 12,
      durationTurns: 17,
      winnerId: null,
      founding: true,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const npp = nppInLane("Nora", "1", TURN % 4);
    const nppVoter = nppInLane("Victor", "1", TURN % 4);
    await db.collection("npps").insertMany([npp, nppVoter]);
    await db.collection("nationalPartyCandidates").insertMany([
      {
        _id: id(),
        electionId,
        characterId: alice._id,
        characterName: "Alice",
        partyId: "1",
        countryId: "TER",
        position: "chair",
        enteredAt: NOW,
        status: "active",
        isNpp: false,
      },
      {
        _id: id(),
        electionId,
        characterId: bob._id,
        characterName: "Bob",
        partyId: "1",
        countryId: "TER",
        position: "chair",
        enteredAt: NOW,
        status: "active",
        isNpp: false,
      },
      {
        _id: id(),
        electionId,
        characterId: npp._id,
        characterName: npp.name,
        partyId: "1",
        countryId: "TER",
        position: "chair",
        enteredAt: NOW,
        status: "active",
        isNpp: true,
        nppId: npp._id,
      },
    ]);

    // Outsider and banned member are rejected before any ballot write.
    as(carol);
    expect(
      (
        await voteNationalParty(
          new Request("http://localhost/vote", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ candidateId: npp._id.toString(), position: "chair" }),
          }),
          { params: Promise.resolve({ code: "ter", id: "1" }) }
        )
      ).status
    ).toBe(403);
    as(dave, { isBanned: true });
    expect(
      (
        await voteNationalParty(
          new Request("http://localhost/vote", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ candidateId: npp._id.toString(), position: "chair" }),
          }),
          { params: Promise.resolve({ code: "ter", id: "1" }) }
        )
      ).status
    ).toBe(403);

    // A human member can vote for an NPP candidate and change that vote; one row survives.
    as(alice);
    expect(
      (
        await voteNationalParty(
          new Request("http://localhost/vote", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ candidateId: npp._id.toString(), position: "chair" }),
          }),
          { params: Promise.resolve({ code: "ter", id: "1" }) }
        )
      ).status
    ).toBe(200);
    expect(
      (
        await voteNationalParty(
          new Request("http://localhost/vote", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ candidateId: bob._id.toString(), position: "chair" }),
          }),
          { params: Promise.resolve({ code: "ter", id: "1" }) }
        )
      ).status
    ).toBe(200);
    const aliceBallots = await db
      .collection("nationalPartyVotes")
      .find({ electionId, voterId: alice._id })
      .toArray();
    expect(aliceBallots).toHaveLength(1);
    expect(aliceBallots[0]!.candidateId.equals(bob._id)).toBe(true);

    // Human and NPP voters share the same ballot collection and voter columns.
    as(bob);
    expect(
      (
        await voteNationalParty(
          new Request("http://localhost/vote", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ candidateId: alice._id.toString(), position: "chair" }),
          }),
          { params: Promise.resolve({ code: "ter", id: "1" }) }
        )
      ).status
    ).toBe(200);

    const nppVotes = await db
      .collection("nationalPartyVotes")
      .countDocuments({ electionId, voterIsNpp: true });
    expect(nppVotes).toBe(0);
    const result = await processTerenaPoliticalActivity(db, NOW, TURN);
    expect(result.votes).toBeGreaterThanOrEqual(1);
    const nppBallot = await db
      .collection("nationalPartyVotes")
      .findOne({ electionId, voterIsNpp: true });
    expect(nppBallot).toBeTruthy();
    expect(nppBallot!.voterId.equals(nppVoter._id)).toBe(true);
    expect(nppBallot!.voterWeight).toBe(1);
    expect(
      await db.collection("nationalPartyVotes").countDocuments({ electionId, voterId: alice._id })
    ).toBe(1);
    // No NPC mechanism cast a ballot in a human's id.
    expect(
      await db
        .collection("nationalPartyVotes")
        .countDocuments({ electionId, voterIsNpp: true, voterId: { $in: [alice._id, bob._id] } })
    ).toBe(0);
  }, 60_000);

  it("rejects outsider caucus voting, enforces chair/member removal rights, and survives concurrent removal", async () => {
    const db = fixture.db;
    const party = partyDoc(1, "Labour Party", "PARTY_LAB");
    await db.collection("politicalParties").insertOne(party);
    const alice = human("Alice", "1");
    const bob = human("Bob", "1");
    const charlie = human("Charlie", "1");
    const outsider = human("Outsider", "2");
    await db.collection("characters").insertMany([alice, bob, charlie, outsider]);
    const caucusId = id();
    await db.collection("caucuses").insertOne({
      _id: caucusId,
      slug: "labour-left",
      previousSlugs: [],
      name: "Labour Left",
      description: "",
      countryId: "TER",
      partyId: "1",
      chairId: alice._id,
      chairNppId: null,
      viceChairId: null,
      canonicalId: null,
      canonicalShare: null,
      organizationInfluence: 50,
      issuePositions: {},
      whipMode: "soft",
      treasury: 0,
      taxRate: 0,
      lastElectedTurn: TURN,
      nextElectionTurn: null,
      termsServed: 1,
      disbandedAt: null,
      createdBy: alice._id,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await db.collection("caucusMemberships").insertMany(
      [alice, bob, charlie].map((char, index) => ({
        _id: id(),
        caucusId,
        countryId: "TER",
        partyId: "1",
        memberType: "character",
        memberId: char._id,
        role: index === 0 ? "chair" : "member",
        status: "active",
        invitedAt: null,
        joinedAt: NOW,
        joinedAtTurn: TURN - 5,
        leftAt: null,
        complianceScore: -1,
        createdAt: NOW,
        updatedAt: NOW,
      }))
    );
    await db
      .collection("characters")
      .updateMany(
        { _id: { $in: [alice._id, bob._id, charlie._id] } },
        { $set: { factionId: caucusId } }
      );

    const electionId = id();
    await db.collection("caucusChairElections").insertOne({
      _id: electionId,
      caucusId,
      partyId: "1",
      countryId: "TER",
      status: "voting",
      startTime: new Date(NOW.getTime() - 3600_000),
      endTime: new Date(NOW.getTime() + 48 * 3600_000),
      startTurn: TURN - 5,
      endTurn: TURN + 12,
      durationTurns: 17,
      winnerId: null,
      founding: true,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const npp = nppInLane("Nora", "1", 1, { factionId: caucusId });
    await db.collection("npps").insertOne(npp);
    await db.collection("caucusChairCandidates").insertMany([
      {
        _id: id(),
        electionId,
        caucusId,
        characterId: alice._id,
        characterName: "Alice",
        status: "active",
        enteredAt: NOW,
        isNpp: false,
      },
      {
        _id: id(),
        electionId,
        caucusId,
        characterId: bob._id,
        characterName: "Bob",
        status: "active",
        enteredAt: NOW,
        isNpp: false,
      },
      {
        _id: id(),
        electionId,
        caucusId,
        characterId: npp._id,
        characterName: npp.name,
        status: "active",
        enteredAt: NOW,
        isNpp: true,
        nppId: npp._id,
      },
    ]);

    const vote = (candidateId: ObjectId) =>
      voteCaucusChair(
        new Request("http://localhost/vote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ candidateId: candidateId.toString() }),
        }),
        { params: Promise.resolve({ code: "ter", id: "1", slug: "labour-left" }) }
      );

    as(outsider);
    expect((await vote(alice._id)).status).toBe(403);
    as(alice);
    expect((await vote(npp._id)).status).toBe(200);
    expect((await vote(bob._id)).status).toBe(200);
    expect(
      await db.collection("caucusChairVotes").countDocuments({ electionId, voterId: alice._id })
    ).toBe(1);
    expect(
      (
        await db.collection("caucusChairVotes").findOne({ electionId, voterId: alice._id })
      )?.candidateId.equals(bob._id)
    ).toBe(true);

    const remove = () =>
      removeCaucusMember(new Request("http://localhost/members", { method: "DELETE" }), {
        params: Promise.resolve({
          code: "ter",
          id: "1",
          slug: "labour-left",
          memberId: bob._id.toString(),
        }),
      });

    as(charlie);
    expect((await remove()).status).toBe(403);
    as(outsider);
    expect((await remove()).status).toBe(403);
    as(alice);
    const selfRemoval = await removeCaucusMember(
      new Request("http://localhost/members", { method: "DELETE" }),
      {
        params: Promise.resolve({
          code: "ter",
          id: "1",
          slug: "labour-left",
          memberId: alice._id.toString(),
        }),
      }
    );
    expect(selfRemoval.status).toBe(403);

    // Concurrent chair removal attempts converge on one non-active membership row.
    mocks.auth = authFor(alice);
    const results = await Promise.all([remove(), remove()]);
    expect(results.every((r) => [200, 404].includes(r.status))).toBe(true);
    expect(results.some((r) => r.status === 200)).toBe(true);
    const memberships = await db
      .collection("caucusMemberships")
      .find({ caucusId, memberId: bob._id })
      .toArray();
    expect(memberships).toHaveLength(1);
    expect(memberships[0]!.status).toBe("removed");
    expect(
      (await db.collection("characters").findOne({ _id: bob._id }))?.factionId ?? null
    ).toBeNull();
  }, 60_000);

  it("handles competing campaign endorsement requests with ownership checks and one active NPP endorsement", async () => {
    const db = fixture.db;
    await db.collection("politicalParties").insertOne(partyDoc(1, "Labour Party", "PARTY_LAB"));
    const alice = human("Alice", "1", { policies: { economic: 0, social: 0 } });
    const bob = human("Bob", "1", { policies: { economic: 0, social: 0 } });
    const carol = human("Carol", "1", { policies: { economic: 0, social: 0 } });
    await db.collection("characters").insertMany([alice, bob, carol]);
    const npp = nppInLane("Nora", "1", 0, {
      policies: { economic: 0, social: 0 },
      personality: { ambition: 20, loyalty: 50, stubbornness: 50 },
    });
    await db.collection("npps").insertOne(npp);
    const electionId = id();
    await db.collection("elections").insertOne({
      _id: electionId,
      countryId: "TER",
      electionType: "terAssembly",
      state: "FDV",
      status: "active",
      cycle: 1,
      startTurn: TURN - 5,
      primaryEndTurn: TURN + 5,
      endTurn: TURN + 12,
      startTime: new Date(NOW.getTime() - 3600_000),
      primaryEndTime: new Date(NOW.getTime() + 24 * 3600_000),
      endTime: new Date(NOW.getTime() + 48 * 3600_000),
      createdAt: NOW,
      updatedAt: NOW,
    });
    const aliceCandidacyId = id();
    const bobCandidacyId = id();
    await db.collection("electionCandidates").insertMany([
      {
        _id: aliceCandidacyId,
        electionId,
        characterId: alice._id,
        characterName: "Alice",
        party: "1",
        status: "active",
        isNPP: false,
        enteredAt: NOW,
      },
      {
        _id: bobCandidacyId,
        electionId,
        characterId: bob._id,
        characterName: "Bob",
        party: "1",
        status: "active",
        isNPP: false,
        enteredAt: NOW,
      },
    ]);
    await db.collection<NPPRelationship>("nppRelationships").insertMany(
      [alice, bob, carol].map((char) => ({
        _id: `${char._id.toString()}_${npp._id.toString()}`,
        characterId: char._id,
        nppId: npp._id,
        relationshipScore: 100,
        trustScore: 60,
        affinityScore: 60,
        totalAttempts: 1,
        successfulAttempts: 1,
        lastAttemptTurn: TURN - 5,
        createdAt: NOW,
        updatedAt: NOW,
      }))
    );

    const requestEndorsement = (candidacyId: ObjectId) =>
      directAction(
        new Request(`http://localhost/api/npps/${npp._id.toString()}/direct-action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "request_endorsement",
            candidacyId: candidacyId.toString(),
          }),
        }),
        { params: Promise.resolve({ id: npp._id.toString() }) }
      );

    as(alice);
    expect((await requestEndorsement(aliceCandidacyId)).status).toBe(200);
    as(bob);
    expect((await requestEndorsement(bobCandidacyId)).status).toBe(200);

    const active = await db
      .collection("nppEndorsements")
      .find({ nppId: npp._id, electionId, isActive: true })
      .toArray();
    expect(active).toHaveLength(1);
    expect(active[0]!.candidateId.equals(bob._id)).toBe(true);
    expect(active[0]!.source).toBe("arranged");
    expect(active[0]!.arrangedBy.equals(bob._id)).toBe(true);
    expect(
      await db.collection("nppEndorsements").countDocuments({
        nppId: npp._id,
        electionId,
        isActive: false,
        withdrawnReason: "switched",
      })
    ).toBe(1);

    const aliceBefore = await db.collection("characters").findOne({ _id: alice._id });
    const bobBefore = await db.collection("characters").findOne({ _id: bob._id });
    as(carol);
    expect((await requestEndorsement(bobCandidacyId)).status).toBe(400);
    expect(
      await db.collection("nppEndorsements").countDocuments({ nppId: npp._id, isActive: true })
    ).toBe(1);
    expect((await db.collection("characters").findOne({ _id: carol._id }))?.actions).toBe(
      carol.actions
    );
    expect((await db.collection("characters").findOne({ _id: alice._id }))?.actions).toBe(
      aliceBefore!.actions
    );
    expect((await db.collection("characters").findOne({ _id: bob._id }))?.actions).toBe(
      bobBefore!.actions
    );
  }, 60_000);

  it("lets seated humans vote and change votes on a live bill while rejecting unseated voters", async () => {
    const db = fixture.db;
    const alice = human("Alice", "1");
    const bob = human("Bob", "1");
    const carol = human("Carol", "1");
    await db.collection("characters").insertMany([alice, bob, carol]);
    await db.collection("electedOfficials").insertMany([
      {
        _id: id(),
        countryId: "TER",
        officeType: "terAssembly",
        characterId: alice._id,
        seatsHeld: 1,
        isNPP: false,
      },
      {
        _id: id(),
        countryId: "TER",
        officeType: "terAssembly",
        characterId: bob._id,
        seatsHeld: 1,
        isNPP: false,
      },
    ]);
    const billId = id();
    await db.collection("bills").insertOne({
      _id: billId,
      countryId: "TER",
      originChamber: "terAssembly",
      currentChamber: "terAssembly",
      title: "Regional Rail Funding Act",
      summary: "Test bill",
      status: "active",
      category: "infrastructure",
      votes: {},
      votesFor: 0,
      votesAgainst: 0,
      votesAbstain: 0,
      votingEndsAt: new Date(NOW.getTime() + 48 * 3600_000),
      votingEndsOnTurn: TURN + 12,
      proposedAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const act = (vote: "for" | "against" | "abstain") =>
      billAction(
        new Request(`http://localhost/api/congress/bills/${billId.toString()}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "vote", vote }),
        }),
        { params: Promise.resolve({ id: billId.toString() }) }
      );

    as(alice);
    expect((await act("for")).status).toBe(200);
    as(bob);
    expect((await act("against")).status).toBe(200);
    as(carol);
    expect((await act("for")).status).toBe(403);
    as(alice);
    expect((await act("abstain")).status).toBe(200);

    const final = await db.collection("bills").findOne({ _id: billId });
    const votes = (final?.votes ?? {}) as Record<string, string>;
    expect(Object.keys(votes)).toHaveLength(2);
    expect(votes[alice._id.toString()]).toBe("abstain");
    expect(votes[bob._id.toString()]).toBe("against");
    expect(final?.votesFor).toBe(0);
    expect(final?.votesAgainst).toBe(1);
    expect(final?.votesAbstain).toBe(1);
  }, 60_000);

  it("restricts acting cabinet appointments to the seated President and refuses double appointments", async () => {
    const db = fixture.db;
    const usParty = partyDoc(1, "Federal Party", "US_FED", { countryId: "US" });
    await db.collection("politicalParties").insertOne(usParty);
    const president = human("President", "1", { countryId: "US", homeState: "CA" });
    const appointee = human("Appointee", "1", { countryId: "US", homeState: "CA" });
    const rival = human("Rival", "1", { countryId: "US", homeState: "CA" });
    await db.collection("characters").insertMany([president, appointee, rival]);
    await db.collection("electedOfficials").insertOne({
      _id: id(),
      countryId: "US",
      officeType: "president",
      characterId: president._id,
      electedAt: new Date(NOW.getTime() - 30 * 24 * 3600_000),
      seatsHeld: 1,
    });
    const position = getCabinetPositions("US").find((row) => !row.isHeadOfGovernment)!;
    expect(position).toBeTruthy();
    const appoint = (targetId: ObjectId) =>
      appointActingCabinet(
        new Request("http://localhost/api/country/us/executive/cabinet/acting", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            positionId: position.id,
            characterId: targetId.toString(),
          }),
        }),
        { params: Promise.resolve({ code: "us" }) }
      );

    as(rival);
    expect((await appoint(appointee._id)).status).toBe(403);
    as(president);
    expect((await appoint(appointee._id)).status).toBe(200);
    const seated = await db
      .collection("cabinetMembers")
      .findOne({ countryId: "US", positionId: position.id });
    expect(seated?.characterId.equals(appointee._id)).toBe(true);
    expect(seated?.acting).toBe(true);
    expect((await appoint(rival._id)).status).toBe(409);
    expect(
      await db
        .collection("cabinetMembers")
        .countDocuments({ countryId: "US", positionId: position.id })
    ).toBe(1);
  }, 60_000);

  it("executes one party treasury payout under concurrent settlement and ignores replay", async () => {
    const db = fixture.db;
    const alice = human("Alice", "1");
    const target = human("Target", "1", {
      funds: 0,
      currencyBalances: { campaign: 0 },
    });
    await db.collection("characters").insertMany([alice, target]);
    const party = partyDoc(1, "Labour Party", "PARTY_LAB", {
      treasury: 1000,
      chairId: alice._id,
    });
    await db.collection("politicalParties").insertOne(party);
    const txnId = id();
    await db.collection("pendingTreasuryTransactions").insertOne({
      _id: txnId,
      partyId: party._id,
      countryId: "TER",
      type: "send",
      amount: 100,
      targetCharacterId: target._id,
      proposedBy: alice._id,
      proposedAt: NOW,
      proposedAtTurn: TURN,
      status: "open",
      approvalModeAtPropose: "double",
      fundsApprovalMethod: "committee_vote",
      fundsVoteApproved: true,
      fundsVoteProposalId: id(),
      fundsVoteExpiresAt: new Date(NOW.getTime() + 48 * 3600_000),
      expiresAtTurn: TURN + 50,
    });
    const ready = (await db
      .collection<PendingTreasuryTransaction>("pendingTreasuryTransactions")
      .findOne({ _id: txnId }))!;
    const clients = await Promise.all(
      Array.from({ length: 4 }, async () => {
        const client = new MongoClient(fixture.uri);
        await client.connect();
        return client;
      })
    );
    try {
      const results = await Promise.allSettled(
        clients.map((client) =>
          settlePendingTreasuryTransaction({
            db: client.db(fixture.dbName),
            party: party as unknown as PoliticalParty,
            countryId: "TER",
            ready,
            user: {
              character: { _id: alice._id, name: alice.name },
              username: "alice",
              userId: alice.userId.toString(),
            },
            releaseClaimedSlot: async () => {},
            now: new Date(),
          })
        )
      );
      expect(results.some((row) => row.status === "fulfilled")).toBe(true);
    } finally {
      await Promise.all(clients.map((client) => client.close()));
    }

    const partyAfter = await db.collection("politicalParties").findOne({ _id: party._id });
    const targetAfter = await db.collection("characters").findOne({ _id: target._id });
    expect(partyAfter?.treasury).toBe(900);
    expect(targetAfter?.currencyBalances?.campaign).toBe(100);
    expect(
      (await db.collection("pendingTreasuryTransactions").findOne({ _id: txnId }))?.status
    ).toBe("approved");

    // Replaying the stale request after settlement is a no-op.
    const replay = await settlePendingTreasuryTransaction({
      db,
      party: party as unknown as PoliticalParty,
      countryId: "TER",
      ready,
      user: {
        character: { _id: alice._id, name: alice.name },
        username: "alice",
        userId: alice.userId.toString(),
      },
      releaseClaimedSlot: async () => {},
      now: new Date(),
    });
    expect(replay.status).toBe(200);
    expect((await db.collection("politicalParties").findOne({ _id: party._id }))?.treasury).toBe(
      900
    );
    expect(
      (await db.collection("characters").findOne({ _id: target._id }))?.currencyBalances?.campaign
    ).toBe(100);
  }, 60_000);
});
