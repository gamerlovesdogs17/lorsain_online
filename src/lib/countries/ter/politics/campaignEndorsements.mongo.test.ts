import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import {
  REAL_MONGO_ENABLED,
  startIsolatedMongod,
  stopIsolatedMongod,
  type IsolatedMongod,
} from "@/lib/test-utils/realMongoFixture";
import { initializeLocalReplicaSet } from "@/lib/singleplayer/prepareManagedMongo";
import { nppActionLane } from "@/lib/nppAutonomy/v6/rules/actionCadence";
import { withSessionDb } from "@/lib/db/sessionDb";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { nppEndorsementsCollection } from "@/lib/db/repositories/nppEndorsements";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { upsertNppEndorsement } from "@/lib/nppEndorsements";
import { processTerenaCampaignActivity } from "./campaignEndorsements";

const suite = REAL_MONGO_ENABLED ? describe : describe.skip;
const TURN = 100;
const NOW = new Date("2031-04-01T12:00:00Z");

function id() {
  return new ObjectId();
}

function actingNppIds(count: number, turn: number): ObjectId[] {
  const ids: ObjectId[] = [];
  while (ids.length < count) {
    const next = id();
    if (nppActionLane(next) === turn % 4) ids.push(next);
  }
  return ids;
}

interface SeedWorld {
  nppIds: ObjectId[];
  electionId: ObjectId;
  ally: { _id: ObjectId; name: string };
  opponent: { _id: ObjectId; name: string };
  allyCandidateId: ObjectId;
}

async function seedWorld(db: Db, nppCount: number): Promise<SeedWorld> {
  await db.dropDatabase();
  await db.collection("gameState").insertOne({
    _id: "current" as never,
    currentTurn: TURN,
    terenaPoliticalAutonomyEnabled: true,
  });

  const nppIds = actingNppIds(nppCount, TURN);
  await db.collection("npps").insertMany(
    nppIds.map((nppId, index) => ({
      _id: nppId,
      name: `Nora ${index + 1}`,
      countryId: "TER",
      party: "1",
      homeState: "FDV",
      policies: { economic: -3, social: -2 },
      personality: { ambition: 60, loyalty: 60, stubbornness: 40 },
      actionPoints: 3,
      politicalInfluence: 50,
      currentOffice: null,
      factionId: null,
      retiredAt: null,
      isTechnocrat: false,
    }))
  );

  const ally = { _id: id(), name: "Ally Human" };
  const opponent = { _id: id(), name: "Opponent Human" };
  await db.collection("characters").insertMany([
    {
      _id: ally._id,
      userId: id(),
      name: ally.name,
      countryId: "TER",
      party: "1",
      homeState: "FDV",
      policies: { economic: -3, social: -2 },
      actions: 12,
      funds: 5000,
    },
    {
      _id: opponent._id,
      userId: id(),
      name: opponent.name,
      countryId: "TER",
      party: "2",
      homeState: "FDV",
      policies: { economic: 4, social: 4 },
      actions: 12,
      funds: 5000,
    },
  ]);

  const electionId = id();
  await db.collection("elections").insertOne({
    _id: electionId,
    countryId: "TER",
    electionType: "terAssembly",
    state: "FDV",
    cycle: 1,
    status: "active",
    startTurn: TURN - 2,
    primaryEndTurn: TURN + 4,
    endTurn: TURN + 10,
  });
  const allyCandidateId = id();
  await db.collection("electionCandidates").insertMany([
    {
      _id: allyCandidateId,
      electionId,
      characterId: ally._id,
      characterName: ally.name,
      party: "1",
      status: "active",
      isNPP: false,
      enteredAt: NOW,
    },
    {
      _id: id(),
      electionId,
      characterId: opponent._id,
      characterName: opponent.name,
      party: "2",
      status: "active",
      isNPP: false,
      enteredAt: NOW,
    },
    {
      _id: id(),
      electionId,
      characterId: id(),
      characterName: "Nora 1",
      party: "1",
      status: "active",
      isNPP: true,
      nppId: nppIds[0],
      enteredAt: NOW,
    },
  ]);
  return { nppIds, electionId, ally, opponent, allyCandidateId };
}

suite("Terena NPC campaign endorsements (isolated real Mongo)", () => {
  let fixture: IsolatedMongod;

  beforeAll(async () => {
    fixture = await startIsolatedMongod("ahd-ter-campaign-", { replicaSet: "ahd-local" });
    await initializeLocalReplicaSet(fixture.client.db("admin").admin(), new URL(fixture.uri).host);
  }, 120_000);

  afterAll(async () => {
    if (fixture) await stopIsolatedMongod(fixture);
  }, 60_000);

  it("lets an eligible NPC endorse a compatible candidate, spends one action point, and never mutates a human", async () => {
    const db = fixture.db;
    const world = await seedWorld(db, 1);
    const nppId = world.nppIds[0];
    const beforeAlly = await db.collection("characters").findOne({ _id: world.ally._id });
    const beforeOpponent = await db.collection("characters").findOne({ _id: world.opponent._id });

    const first = await processTerenaCampaignActivity(db, NOW, TURN);
    expect(first.created).toBe(1);
    const endorsements = await db
      .collection("nppEndorsements")
      .find({ electionId: world.electionId, isActive: true })
      .toArray();
    expect(endorsements).toHaveLength(1);
    expect(endorsements[0]).toMatchObject({
      source: "npc",
      nppId,
      candidateId: world.ally._id,
      candidateName: world.ally.name,
      candidateIsNPP: false,
      isActive: true,
    });
    expect(endorsements[0]!.score).toBeGreaterThan(0.5);

    const afterNpp = await db.collection("npps").findOne({ _id: nppId });
    expect(afterNpp!.actionPoints).toBe(2);
    expect(afterNpp!.politicalProfile?.lastPoliticalActionTurn).toBe(TURN);
    expect(
      afterNpp!.politicalProfile?.recentActivities.some(
        (entry: { kind: string; candidateId?: string }) =>
          entry.kind === "campaign_endorsement" && entry.candidateId === world.ally._id.toString()
      )
    ).toBe(true);

    // Humans are never acted on or modified: neither their own endorsement
    // record nor their character state changes.
    expect(await db.collection("characters").findOne({ _id: world.ally._id })).toEqual(beforeAlly);
    expect(await db.collection("characters").findOne({ _id: world.opponent._id })).toEqual(
      beforeOpponent
    );
    expect(
      await db.collection("nppEndorsements").countDocuments({ candidateId: world.opponent._id })
    ).toBe(0);

    // Same-turn replay charges nothing and writes nothing; the lane cooldown
    // keeps later turns bounded.
    const second = await processTerenaCampaignActivity(db, NOW, TURN);
    expect(second.created).toBe(0);
    expect((await db.collection("npps").findOne({ _id: nppId }))!.actionPoints).toBe(2);

    await db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { terenaPoliticalAutonomyEnabled: false } });
    const disabled = await processTerenaCampaignActivity(db, NOW, TURN + 8);
    expect(disabled.created).toBe(0);
  }, 60_000);

  it("lets multiple eligible NPCs endorse the same election on one turn", async () => {
    const db = fixture.db;
    const world = await seedWorld(db, 3);

    const result = await processTerenaCampaignActivity(db, NOW, TURN);
    expect(result.created).toBe(3);
    const active = await db
      .collection("nppEndorsements")
      .find({ electionId: world.electionId, isActive: true })
      .toArray();
    expect(active).toHaveLength(3);
    expect(new Set(active.map((row) => row.nppId.toString())).size).toBe(3);
    for (const nppId of world.nppIds) {
      const row = await db.collection("npps").findOne({ _id: nppId });
      expect(row!.actionPoints).toBe(2);
      expect(row!.politicalProfile?.lastPoliticalActionTurn).toBe(TURN);
    }
  }, 60_000);

  it("serializes duplicate concurrent execution with one action charge per NPC", async () => {
    const db = fixture.db;
    const world = await seedWorld(db, 2);

    const [first, second] = await Promise.all([
      processTerenaCampaignActivity(db, NOW, TURN),
      processTerenaCampaignActivity(db, NOW, TURN),
    ]);
    expect(first.created + second.created).toBe(2);
    const docs = await db
      .collection("nppEndorsements")
      .find({ electionId: world.electionId })
      .toArray();
    expect(docs).toHaveLength(2);
    expect(docs.every((row) => row.isActive === true)).toBe(true);
    for (const nppId of world.nppIds) {
      const row = await db.collection("npps").findOne({ _id: nppId });
      expect(row!.actionPoints).toBe(2);
      expect(row!.politicalProfile?.lastPoliticalActionTurn).toBe(TURN);
    }
  }, 60_000);

  it("rolls back action claims and profile updates when the endorsement write fails", async () => {
    const db = fixture.db;
    const world = await seedWorld(db, 1);
    await db.createCollection("nppEndorsements", {
      validator: { source: { $ne: "npc" } },
    });

    await expect(processTerenaCampaignActivity(db, NOW, TURN)).rejects.toThrow();

    const npp = await db.collection("npps").findOne({ _id: world.nppIds[0] });
    expect(npp!.actionPoints).toBe(3);
    expect(npp!.politicalProfile).toBeUndefined();
    expect(await db.collection("nppEndorsements").countDocuments()).toBe(0);
  }, 60_000);

  it("keeps one active endorsement when a human-arranged and an NPC endorsement race on the same NPP", async () => {
    const db = fixture.db;
    const world = await seedWorld(db, 1);
    const nppId = world.nppIds[0];
    const nppDoc = await nppsCollection(db).findOne({ _id: nppId });
    const candidateDoc = await electionCandidatesCollection(db).findOne({
      _id: world.allyCandidateId,
    });
    expect(nppDoc).not.toBeNull();
    expect(candidateDoc).not.toBeNull();

    const [npcResult] = await Promise.all([
      processTerenaCampaignActivity(db, NOW, TURN),
      withSessionDb(db, async (tx) => {
        await upsertNppEndorsement(tx, {
          npp: nppDoc!,
          candidate: candidateDoc!,
          source: "arranged",
          now: NOW,
          currentTurn: TURN,
          candidateCountAtDecision: 2,
          electionPhaseAtDecision: "primary",
          arrangedBy: candidateDoc!.characterId,
          arrangedByParty: "1",
        });
      }),
    ]);

    const active = await nppEndorsementsCollection(db)
      .find({ nppId, electionId: world.electionId, isActive: true })
      .toArray();
    expect(active).toHaveLength(1);
    expect(active[0]!.candidateId.equals(world.ally._id)).toBe(true);
    const after = await nppsCollection(db).findOne({ _id: nppId });
    expect([2, 3]).toContain(after!.actionPoints);
    expect(npcResult.created).toBeLessThanOrEqual(1);
  }, 60_000);
});
