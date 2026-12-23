import { describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { terenaOpeningId } from "../../openingIds";
import {
  castTerenaAssemblyLeadershipBallot,
  issueTerenaWhipRecommendation,
  loadTerenaWhipRecommendation,
  nominateForTerenaAssemblyLeadership,
  openTerenaLeadershipChallenge,
  processTerenaAssemblyLeadershipLifecycle,
  setTerenaFloorLeaderPriority,
} from "./host";
import { readTerenaAssemblyLeadership } from "./read";
import type { TerenaLeadershipElection, TerenaLeadershipTerm } from "./types";

async function all<T>(db: Db, name: string): Promise<T[]> {
  return (await db.collection(name).find({}).toArray()) as T[];
}

const NOW = (turn: number) => new Date(Date.UTC(2031, 3, 1) + turn * 86_400_000);

interface SeededMember {
  id: ObjectId;
  identity: string;
  name: string;
  party: string;
  isNPP: boolean;
  officeId: ObjectId;
  nppId: ObjectId | null;
  characterId: ObjectId | null;
}

function seedWorld(options: {
  party: string;
  npcCount: number;
  humanCount: number;
  canonicalWhip?: boolean;
}) {
  const { db, memory } = createTransactionalMemoryDb();
  const parties = [
    {
      _id: new ObjectId(),
      countryId: "TER",
      sequentialId: Number(options.party),
      name: "Labour Party",
      abbreviation: "LAB",
      color: "#c94b4b",
      canonicalPartyId: "PARTY_LAB",
      economicPosition: -1,
      socialPosition: 0,
    },
  ];
  const members: SeededMember[] = [];
  const npps: Record<string, unknown>[] = [];
  const characters: Record<string, unknown>[] = [];
  const officials: Record<string, unknown>[] = [];
  const mkOfficial = (
    party: string,
    name: string,
    input: { nppId: ObjectId | null; characterId: ObjectId | null; isNPP: boolean; index: number }
  ) => {
    const officeId = new ObjectId();
    officials.push({
      _id: officeId,
      countryId: "TER",
      officeType: "terAssembly",
      state: "P01",
      constituencyId: `C${String(input.index).padStart(3, "0")}`,
      characterId: input.characterId,
      nppId: input.nppId,
      characterName: name,
      party,
      isNPP: input.isNPP,
      seatsHeld: 1,
      electedAt: new Date("2030-06-01T00:00:00Z"),
      termEnds: new Date("2034-06-01T00:00:00Z"),
      terenaAssemblyTerm: {
        pollDate: "2030-05-12",
        assumptionDate: "2030-06-01",
        termEnd: "2034-06-01",
        cycle: 2030,
        status: "sitting",
      },
      createdAt: NOW(1),
      updatedAt: NOW(1),
    });
    return officeId;
  };
  for (let index = 0; index < options.npcCount; index += 1) {
    const party = options.party;
    const nppId =
      index === 0 && options.canonicalWhip ? terenaOpeningId("npp", "NPC013") : new ObjectId();
    const name = index === 0 && options.canonicalWhip ? "Kira Melen" : `NPP ${index + 1}`;
    npps.push({
      _id: nppId,
      countryId: "TER",
      name,
      party,
      sequentialId: 100 + index,
      avatarUrl: null,
      retiredAt: null,
      politicalInfluence: 55 + index * 3,
      favorability: 55,
      policies: { economic: -3, social: -1 },
      personality: { loyalty: 60, ambition: 65, stubbornness: 35 },
      politicalProfile: { institutionalLoyalty: 70 },
    });
    const officeId = mkOfficial(party, name, {
      nppId,
      characterId: null,
      isNPP: true,
      index: index + 1,
    });
    members.push({
      id: nppId,
      identity: `npp:${nppId.toHexString()}`,
      name,
      party,
      isNPP: true,
      officeId,
      nppId,
      characterId: null,
    });
  }
  for (let index = 0; index < options.humanCount; index += 1) {
    const party = options.party;
    const characterId = new ObjectId();
    const name = `Human ${index + 1}`;
    characters.push({
      _id: characterId,
      countryId: "TER",
      name,
      party,
      sequentialId: 200 + index,
      avatarUrl: null,
      policies: { economic: -2, social: -1 },
      politicalInfluence: 50,
      favorability: 55,
      createdAt: NOW(1),
    });
    const officeId = mkOfficial(party, name, {
      nppId: null,
      characterId,
      isNPP: false,
      index: options.npcCount + index + 1,
    });
    members.push({
      id: characterId,
      identity: `player:${characterId.toHexString()}`,
      name,
      party,
      isNPP: false,
      officeId,
      nppId: null,
      characterId,
    });
  }
  memory.seed("politicalParties", parties);
  memory.seed("npps", npps);
  memory.seed("characters", characters);
  memory.seed("electedOfficials", officials);
  return { db, memory, members, officials };
}

describe("Terena Assembly Floor Leader and Whip lifecycle", () => {
  it("preserves an eligible canonical Whip and opens contests for the other office", async () => {
    const { db } = seedWorld({
      party: "1",
      npcCount: 4,
      humanCount: 0,
      canonicalWhip: true,
    });
    await processTerenaAssemblyLeadershipLifecycle(db, { now: NOW(1), currentTurn: 1 });
    const terms = await all<TerenaLeadershipTerm>(db, "terenaAssemblyLeadershipTerms");
    const canonical = terms.find(
      (term) => term.office === "whip" && term.source === "canonical_opening"
    );
    expect(canonical?.holderName).toBe("Kira Melen");
    expect(canonical?.endedTurn).toBeNull();
    const elections = await all<TerenaLeadershipElection>(db, "terenaAssemblyLeadershipElections");
    expect(
      elections.some((row) => row.office === "floorLeader" && row.status === "nominating")
    ).toBe(true);
    expect(elections.some((row) => row.office === "whip")).toBe(false);
    const model = await readTerenaAssemblyLeadership(db, { currentTurn: 1 });
    expect(model.parties[0]?.whip?.name).toBe("Kira Melen");
    expect(model.parties[0]?.floorLeader).toBeNull();
    expect(model.parties[0]?.contests).toHaveLength(1);
    expect(model.parties[0]?.permissions.whip.issueWhipRecommendations).toBe(true);
  });

  it("lets seated members nominate, vote and elect an NPC delegation leadership", async () => {
    const { db } = seedWorld({ party: "1", npcCount: 5, humanCount: 0 });
    await processTerenaAssemblyLeadershipLifecycle(db, { now: NOW(1), currentTurn: 1 });
    const elections = () => all<TerenaLeadershipElection>(db, "terenaAssemblyLeadershipElections");
    let whip = (await elections()).find((row) => row.office === "whip")!;
    expect(whip.status).toBe("nominating");
    expect(whip.candidates.length).toBe(2);
    expect(whip.candidates.every((row) => row.isNPP && row.nominatedBy === "npc_delegation")).toBe(
      true
    );

    await processTerenaAssemblyLeadershipLifecycle(db, { now: NOW(3), currentTurn: 3 });
    whip = (await elections()).find((row) => row.office === "whip")!;
    expect(whip.status).toBe("voting");
    expect(Object.keys(whip.ballots).length).toBe(5);

    await processTerenaAssemblyLeadershipLifecycle(db, { now: NOW(5), currentTurn: 5 });
    whip = (await elections()).find((row) => row.office === "whip")!;
    expect(whip.status).toBe("completed");
    expect(whip.winnerIdentity).toBeTruthy();
    expect(whip.rounds.length).toBeGreaterThanOrEqual(1);
    const terms = await all<TerenaLeadershipTerm>(db, "terenaAssemblyLeadershipTerms");
    const active = terms.find((term) => term.office === "whip" && term.endedTurn === null);
    expect(active?.holderIdentity).toBe(whip.winnerIdentity);
    expect(active?.source).toBe("election");
  });

  it("lets a human member win, vote once, issue a whip recommendation and floor priority, and replace a leader by challenge", async () => {
    const { db, memory, members } = seedWorld({ party: "1", npcCount: 0, humanCount: 2 });
    const [first, second] = members;
    const billId = new ObjectId();
    memory.seed("bills", [{ _id: billId, countryId: "TER", title: "Test bill" }]);

    await processTerenaAssemblyLeadershipLifecycle(db, { now: NOW(1), currentTurn: 1 });
    const nominateWhip = await nominateForTerenaAssemblyLeadership(db, {
      characterId: first!.characterId!,
      office: "whip",
      now: NOW(1),
      currentTurn: 1,
    });
    expect(nominateWhip.status).toBe(200);
    const nominateLeader = await nominateForTerenaAssemblyLeadership(db, {
      characterId: first!.characterId!,
      office: "floorLeader",
      now: NOW(1),
      currentTurn: 1,
    });
    expect(nominateLeader.status).toBe(200);

    await processTerenaAssemblyLeadershipLifecycle(db, { now: NOW(3), currentTurn: 3 });
    const elections = () => all<TerenaLeadershipElection>(db, "terenaAssemblyLeadershipElections");
    const whipElection = (await elections()).find((row) => row.office === "whip")!;
    const floorElection = (await elections()).find((row) => row.office === "floorLeader")!;
    const candidateId = whipElection.candidates[0]!._id;
    const firstVote = await castTerenaAssemblyLeadershipBallot(db, {
      characterId: first!.characterId!,
      electionId: whipElection._id,
      candidateId,
      now: NOW(3),
      currentTurn: 3,
    });
    expect(firstVote.status).toBe(200);
    const duplicate = await castTerenaAssemblyLeadershipBallot(db, {
      characterId: first!.characterId!,
      electionId: whipElection._id,
      candidateId,
      now: NOW(3),
      currentTurn: 3,
    });
    expect(duplicate.status).toBe(200);
    const floorVote = await castTerenaAssemblyLeadershipBallot(db, {
      characterId: first!.characterId!,
      electionId: floorElection._id,
      candidateId: floorElection.candidates[0]!._id,
      now: NOW(3),
      currentTurn: 3,
    });
    expect(floorVote.status).toBe(200);
    const secondWhipVote = await castTerenaAssemblyLeadershipBallot(db, {
      characterId: second!.characterId!,
      electionId: whipElection._id,
      candidateId,
      now: NOW(3),
      currentTurn: 3,
    });
    expect(secondWhipVote.status).toBe(200);
    const secondFloorVote = await castTerenaAssemblyLeadershipBallot(db, {
      characterId: second!.characterId!,
      electionId: floorElection._id,
      candidateId: floorElection.candidates[0]!._id,
      now: NOW(3),
      currentTurn: 3,
    });
    expect(secondFloorVote.status).toBe(200);
    const outsider = await castTerenaAssemblyLeadershipBallot(db, {
      characterId: new ObjectId(),
      electionId: whipElection._id,
      candidateId,
      now: NOW(3),
      currentTurn: 3,
    });
    expect(outsider.status).toBe(403);

    await processTerenaAssemblyLeadershipLifecycle(db, { now: NOW(5), currentTurn: 5 });
    const terms = () => all<TerenaLeadershipTerm>(db, "terenaAssemblyLeadershipTerms");
    expect(
      (await terms()).some(
        (term) => term.office === "whip" && term.holderIdentity === first!.identity
      )
    ).toBe(true);
    expect(
      (await terms()).some(
        (term) => term.office === "floorLeader" && term.holderIdentity === first!.identity
      )
    ).toBe(true);

    const recommendation = await issueTerenaWhipRecommendation(db, {
      characterId: first!.characterId!,
      party: "1",
      billId,
      recommendation: "support",
      note: "Budget urgency",
      now: NOW(5),
      currentTurn: 5,
    });
    expect(recommendation.status).toBe(200);
    expect((await loadTerenaWhipRecommendation(db, billId, "1"))?.recommendation).toBe("support");
    const notLeader = await issueTerenaWhipRecommendation(db, {
      characterId: second!.characterId!,
      party: "1",
      billId,
      recommendation: "oppose",
      now: NOW(5),
      currentTurn: 5,
    });
    expect(notLeader.status).toBe(403);
    const priority = await setTerenaFloorLeaderPriority(db, {
      characterId: first!.characterId!,
      party: "1",
      billId,
      priority: "priority",
      now: NOW(5),
      currentTurn: 5,
    });
    expect(priority.status).toBe(200);

    const earlyChallenge = await openTerenaLeadershipChallenge(db, {
      challengerCharacterId: second!.characterId!,
      office: "whip",
      now: NOW(6),
      currentTurn: 6,
    });
    expect(earlyChallenge.status).toBe(409);
    const challenge = await openTerenaLeadershipChallenge(db, {
      challengerCharacterId: second!.characterId!,
      office: "whip",
      now: NOW(12),
      currentTurn: 12,
    });
    expect(challenge.status).toBe(200);
    const open = (await elections()).find(
      (row) => row.office === "whip" && row.status === "nominating"
    );
    expect(open?.reason).toBe("challenge");
    expect(open?.candidates.some((candidate) => candidate.identity === second!.identity)).toBe(
      true
    );
    expect(open?.candidates.some((candidate) => candidate.identity === first!.identity)).toBe(
      false
    );
  });

  it("closes a term when the holder loses the mandate and opens a vacancy election", async () => {
    const { db, members } = seedWorld({ party: "1", npcCount: 3, humanCount: 0 });
    await processTerenaAssemblyLeadershipLifecycle(db, { now: NOW(1), currentTurn: 1 });
    await processTerenaAssemblyLeadershipLifecycle(db, { now: NOW(3), currentTurn: 3 });
    await processTerenaAssemblyLeadershipLifecycle(db, { now: NOW(5), currentTurn: 5 });
    const term = (await all<TerenaLeadershipTerm>(db, "terenaAssemblyLeadershipTerms")).find(
      (row) => row.office === "whip" && row.endedTurn === null
    );
    expect(term).toBeTruthy();
    const holder = members.find((member) => member.identity === term!.holderIdentity)!;
    await db.collection("electedOfficials").deleteOne({ _id: holder.officeId });
    await processTerenaAssemblyLeadershipLifecycle(db, { now: NOW(6), currentTurn: 6 });
    const ended = (await all<TerenaLeadershipTerm>(db, "terenaAssemblyLeadershipTerms")).find(
      (row) => row._id.equals(term!._id)
    );
    expect(ended?.endedTurn).toBe(6);
    expect(ended?.endedReason).toBe("lost_mandate");
    const vacancy = (
      await all<TerenaLeadershipElection>(db, "terenaAssemblyLeadershipElections")
    ).find((row) => row.office === "whip" && row.status === "nominating" && row.openedTurn === 6);
    expect(vacancy?.reason).toBe("vacancy");
  });
});
