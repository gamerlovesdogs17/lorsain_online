import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import {
  REAL_MONGO_ENABLED,
  startIsolatedMongod,
  stopIsolatedMongod,
  type IsolatedMongod,
} from "@/lib/test-utils/realMongoFixture";
import { initializeLocalReplicaSet } from "@/lib/singleplayer/prepareManagedMongo";
import { nppActionLane } from "@/lib/nppAutonomy/v6/rules/actionCadence";
import { processTerenaCampaignActivity } from "./campaignEndorsements";

const suite = REAL_MONGO_ENABLED ? describe : describe.skip;
const TURN = 100;
const NOW = new Date("2031-04-01T12:00:00Z");

function id() {
  return new ObjectId();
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
    await db.dropDatabase();
    await db.collection("gameState").insertOne({
      _id: "current" as never,
      currentTurn: TURN,
      terenaPoliticalAutonomyEnabled: true,
    });

    let nppId = id();
    while (nppActionLane(nppId) !== TURN % 4) nppId = id();
    const npp = {
      _id: nppId,
      name: "Nora",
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
    };
    await db.collection("npps").insertOne(npp);

    const humanUserId = id();
    const ally = {
      _id: id(),
      userId: humanUserId,
      name: "Ally Human",
      countryId: "TER",
      party: "1",
      homeState: "FDV",
      policies: { economic: -3, social: -2 },
      actions: 12,
      funds: 5000,
    };
    const opponent = {
      _id: id(),
      userId: id(),
      name: "Opponent Human",
      countryId: "TER",
      party: "2",
      homeState: "FDV",
      policies: { economic: 4, social: 4 },
      actions: 12,
      funds: 5000,
    };
    await db.collection("characters").insertMany([ally, opponent]);
    const beforeAlly = await db.collection("characters").findOne({ _id: ally._id });
    const beforeOpponent = await db.collection("characters").findOne({ _id: opponent._id });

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
    await db.collection("electionCandidates").insertMany([
      {
        _id: id(),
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
        characterName: npp.name,
        party: "1",
        status: "active",
        isNPP: true,
        nppId,
        enteredAt: NOW,
      },
    ]);

    const first = await processTerenaCampaignActivity(db, NOW, TURN);
    expect(first.created).toBe(1);
    const endorsements = await db
      .collection("nppEndorsements")
      .find({ electionId, isActive: true })
      .toArray();
    expect(endorsements).toHaveLength(1);
    expect(endorsements[0]).toMatchObject({
      source: "npc",
      nppId,
      candidateId: ally._id,
      candidateName: ally.name,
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
          entry.kind === "campaign_endorsement" && entry.candidateId === ally._id.toString()
      )
    ).toBe(true);

    // Humans are never acted on or modified: neither their own endorsement
    // record nor their character state changes.
    expect(await db.collection("characters").findOne({ _id: ally._id })).toEqual(beforeAlly);
    expect(await db.collection("characters").findOne({ _id: opponent._id })).toEqual(
      beforeOpponent
    );
    expect(
      await db.collection("nppEndorsements").countDocuments({ candidateId: opponent._id })
    ).toBe(0);

    // Same-turn replay charges nothing and writes nothing; the lane cooldown
    // and one-endorsement-per-election rule keep later turns bounded.
    const second = await processTerenaCampaignActivity(db, NOW, TURN);
    expect(second.created).toBe(0);
    expect((await db.collection("npps").findOne({ _id: nppId }))!.actionPoints).toBe(2);

    await db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { terenaPoliticalAutonomyEnabled: false } });
    const disabled = await processTerenaCampaignActivity(db, NOW, TURN + 8);
    expect(disabled.created).toBe(0);
  }, 60_000);
});
