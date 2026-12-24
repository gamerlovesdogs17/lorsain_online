import { describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import {
  nominateTerenaJustice,
  processTerenaJudiciaryPhase,
  readTerenaJudicialState,
} from "@/lib/countries/ter/judicial";
import { processNpcJudicialAgency } from "./npcJudicialHost";
import { TER_ELECTIONS } from "@/lib/countries/ter/elections";
import { runCountryElectionEntries } from "@/lib/turn/countryElectionPhase";

vi.mock("@/lib/news", () => ({
  createSystemNewsPost: vi.fn().mockResolvedValue(undefined),
}));

const NOW = new Date("2028-03-01T00:00:00Z");

function fixture(
  options: { president?: "npp" | "human"; lawCandidate?: boolean; noviceCandidate?: boolean } = {}
) {
  const { db, memory } = createTransactionalMemoryDb();
  Object.assign(db, { databaseName: "lorsain-2-test-terena-continuity-npc-judicial" });
  Object.assign(db.client, { options: { hosts: [{ host: "127.0.0.1" }] } });
  const ids = {
    presidentNpp: new ObjectId(),
    presidentCharacter: new ObjectId(),
    lawCandidate: new ObjectId(),
    noviceCandidate: new ObjectId(),
  };
  const isNppPresident = options.president !== "human";
  memory.seed("gameState", [
    {
      _id: "current",
      preset: "2028-default",
      startingYear: 2028,
      currentTurn: 10,
      preIteration: { active: false },
      preIterationTurns: 0,
    },
  ]);
  memory.seed("countryGameStates", [{ _id: "TER", countryId: "TER" }]);

  const npps: Record<string, unknown>[] = [];
  const officials: Record<string, unknown>[] = [];
  const characters: Record<string, unknown>[] = [];

  for (let seat = 0; seat < 9; seat += 1) {
    if (seat === 1) {
      officials.push({
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "constitutional_court_justice",
        courtSeatIndex: 1,
        nppId: null,
        characterId: null,
        isNPP: false,
        characterName: "Vacant",
        party: null,
        seatsHeld: 0,
        vacatedAt: NOW,
        vacancyReason: "term_expired",
      });
      continue;
    }
    const justiceId = new ObjectId();
    npps.push({
      _id: justiceId,
      countryId: "TER",
      name: `Justice ${seat}`,
      party: "independent",
      currentOffice: { type: "constitutional_court_justice" },
      policies: { economic: 0, social: 0 },
      favorability: 50,
      politicalInfluence: 10,
      personality: { loyalty: 50, ambition: 50, stubbornness: 50 },
      retiredAt: null,
    });
    officials.push({
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "constitutional_court_justice",
      courtSeatIndex: seat,
      nppId: justiceId,
      characterId: null,
      isNPP: true,
      characterName: `Justice ${seat}`,
      party: "independent",
      seatsHeld: 1,
      courtChief: seat === 0,
      termEnds: null,
    });
  }

  if (isNppPresident) {
    npps.push({
      _id: ids.presidentNpp,
      countryId: "TER",
      name: "President Ora Venn",
      party: "3",
      currentOffice: { type: "president" },
      policies: { economic: 0.1, social: -2.3 },
      favorability: 55,
      politicalInfluence: 80,
      personality: { loyalty: 60, ambition: 65, stubbornness: 50 },
      retiredAt: null,
    });
    officials.push({
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "president",
      nppId: ids.presidentNpp,
      characterId: null,
      isNPP: true,
      party: "3",
      characterName: "President Ora Venn",
      seatsHeld: 1,
    });
  } else {
    characters.push({
      _id: ids.presidentCharacter,
      countryId: "TER",
      name: "President Liora Venn",
      party: "3",
      policies: { economic: 0.1, social: -2.3 },
    });
    officials.push({
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "president",
      nppId: null,
      characterId: ids.presidentCharacter,
      isNPP: false,
      party: "3",
      characterName: "President Liora Venn",
      seatsHeld: 1,
    });
  }

  const voters = [
    { party: "3", seats: 100, policies: { economic: 0.1, social: -2.3 }, name: "Government Whip" },
    { party: "1", seats: 150, policies: { economic: -2.4, social: -1.9 }, name: "Opposition One" },
    { party: "2", seats: 100, policies: { economic: 1.9, social: 1.3 }, name: "Opposition Two" },
    { party: "4", seats: 60, policies: { economic: -2.1, social: -2.8 }, name: "Opposition Four" },
    {
      party: "independent",
      seats: 10,
      policies: { economic: -0.2, social: -0.3 },
      name: "Independent Member",
    },
  ];
  for (const voter of voters) {
    const voterId = new ObjectId();
    npps.push({
      _id: voterId,
      countryId: "TER",
      name: voter.name,
      party: voter.party,
      currentOffice: { type: "terAssembly" },
      policies: voter.policies,
      favorability: 50,
      politicalInfluence: 10,
      personality: { loyalty: 50, ambition: 50, stubbornness: 50 },
      politicalProfile: { institutionalLoyalty: 50 },
      retiredAt: null,
    });
    officials.push({
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      state: "P01",
      constituencyId: "C001",
      nppId: voterId,
      characterId: null,
      isNPP: true,
      party: voter.party,
      characterName: voter.name,
      seatsHeld: voter.seats,
    });
  }

  if (options.lawCandidate !== false) {
    npps.push({
      _id: ids.lawCandidate,
      countryId: "TER",
      name: "Legal Scholar",
      party: "independent",
      currentOffice: null,
      policies: { economic: 0, social: 0 },
      terenaBackground: "law",
      favorability: 50,
      politicalInfluence: 10,
      personality: { loyalty: 50, ambition: 50, stubbornness: 50 },
      retiredAt: null,
    });
  }
  if (options.noviceCandidate !== false) {
    npps.push({
      _id: ids.noviceCandidate,
      countryId: "TER",
      name: "Novice Citizen",
      party: "independent",
      currentOffice: null,
      policies: { economic: 0, social: 0 },
      favorability: 50,
      politicalInfluence: 10,
      personality: { loyalty: 50, ambition: 50, stubbornness: 50 },
      retiredAt: null,
    });
  }
  memory.seed("npps", npps);
  memory.seed("electedOfficials", officials);
  memory.seed("characters", characters);
  return { db, memory, ids };
}

function forSeats(ballots: Record<string, { vote: string; seats: number }>): number {
  return Object.values(ballots)
    .filter((ballot) => ballot.vote === "for")
    .reduce((sum, ballot) => sum + ballot.seats, 0);
}

describe("NPC judicial agency host", () => {
  it("nominates the best qualified nonpartisan candidate and confirms through NPC Assembly ballots", async () => {
    const f = fixture();
    const first = await processNpcJudicialAgency(f.db, { now: NOW, currentTurn: 10 });
    expect(first).toMatchObject({
      nominationsCreated: 1,
      pendingNominations: 1,
      ballotsCast: 5,
    });
    const judicial = await readTerenaJudicialState(f.db);
    expect(judicial.nominations).toHaveLength(1);
    const nomination = judicial.nominations[0]!;
    expect(nomination.seatIndex).toBe(1);
    expect(nomination.nomineeId).toBe(f.ids.lawCandidate.toHexString());
    expect(nomination.status).toBe("pending_confirmation");
    expect(forSeats(nomination.ballots)).toBe(420);

    const duplicate = await processNpcJudicialAgency(f.db, { now: NOW, currentTurn: 10 });
    expect(duplicate).toMatchObject({
      nominationsCreated: 0,
      ballotsCast: 0,
      pendingNominations: 1,
    });

    const resolved = await processTerenaJudiciaryPhase(NOW, 11, f.db);
    expect(resolved.confirmationsResolved).toBe(1);
    const seat = await electedOfficialsCollection(f.db).findOne({
      countryId: "TER",
      officeType: "constitutional_court_justice",
      courtSeatIndex: 1,
    });
    expect(seat).toMatchObject({
      nppId: f.ids.lawCandidate,
      characterName: "Legal Scholar",
      party: "independent",
      isNPP: true,
      seatsHeld: 1,
    });
    expect(seat?.termEnds).toBeInstanceOf(Date);
  });

  it("rejects a weakly qualified nominee, avoids renominating them to the same seat and confirms a replacement", async () => {
    const f = fixture({ lawCandidate: false });
    const first = await processNpcJudicialAgency(f.db, { now: NOW, currentTurn: 10 });
    expect(first).toMatchObject({ nominationsCreated: 1, pendingNominations: 1, ballotsCast: 5 });
    const state = await readTerenaJudicialState(f.db);
    const nomination = state.nominations[0]!;
    expect(nomination.nomineeId).toBe(f.ids.noviceCandidate.toHexString());
    expect(forSeats(nomination.ballots)).toBe(100);

    const resolved = await processTerenaJudiciaryPhase(NOW, 11, f.db);
    expect(resolved.confirmationsResolved).toBe(1);
    const rejected = await readTerenaJudicialState(f.db);
    expect(rejected.nominations[0]?.status).toBe("rejected");
    const vacant = await electedOfficialsCollection(f.db).findOne({
      countryId: "TER",
      officeType: "constitutional_court_justice",
      courtSeatIndex: 1,
    });
    expect(vacant).toMatchObject({ seatsHeld: 0, nppId: null });

    const retry = await processNpcJudicialAgency(f.db, { now: NOW, currentTurn: 12 });
    expect(retry).toMatchObject({ nominationsCreated: 0, pendingNominations: 0 });

    const replacement = new ObjectId();
    await f.db.collection("npps").insertOne({
      _id: replacement,
      countryId: "TER",
      name: "Experienced Jurist",
      party: "independent",
      currentOffice: null,
      policies: { economic: 0, social: 0 },
      terenaBackground: "law",
      favorability: 50,
      politicalInfluence: 10,
      personality: { loyalty: 50, ambition: 50, stubbornness: 50 },
      retiredAt: null,
    });
    const replacementRun = await processNpcJudicialAgency(f.db, {
      now: NOW,
      currentTurn: 13,
    });
    expect(replacementRun).toMatchObject({ nominationsCreated: 1, pendingNominations: 1 });
    const stateAfter = await readTerenaJudicialState(f.db);
    expect(stateAfter.nominations[1]).toMatchObject({
      status: "pending_confirmation",
      nomineeId: replacement.toHexString(),
    });
    expect(forSeats(stateAfter.nominations[1]!.ballots)).toBe(420);

    const confirmed = await processTerenaJudiciaryPhase(NOW, 14, f.db);
    expect(confirmed.confirmationsResolved).toBe(1);
    const seat = await electedOfficialsCollection(f.db).findOne({
      countryId: "TER",
      officeType: "constitutional_court_justice",
      courtSeatIndex: 1,
    });
    expect(seat).toMatchObject({ nppId: replacement, seatsHeld: 1 });
  });

  it("votes on a human President's nomination without making nominations", async () => {
    const f = fixture({ president: "human" });
    const nominated = await nominateTerenaJustice(f.db, {
      seatIndex: 1,
      nominee: { kind: "npp", id: f.ids.lawCandidate },
      turn: 10,
      date: "2028-03-01",
      now: NOW,
    });
    expect(nominated.ok).toBe(true);
    const result = await processNpcJudicialAgency(f.db, { now: NOW, currentTurn: 10 });
    expect(result).toMatchObject({
      nominationsCreated: 0,
      pendingNominations: 1,
      ballotsCast: 5,
    });
    const state = await readTerenaJudicialState(f.db);
    expect(state.nominations).toHaveLength(1);
    expect(forSeats(state.nominations[0]!.ballots)).toBe(420);
  });

  it("skips a high-ranked candidate who actually holds an incompatible elected office", async () => {
    const f = fixture();
    const blocked = new ObjectId();
    await f.db.collection("npps").insertOne({
      _id: blocked,
      countryId: "TER",
      name: "Popular Assembly Member",
      party: "independent",
      currentOffice: null,
      policies: { economic: 0, social: 0 },
      terenaBackground: "law",
      favorability: 85,
      politicalInfluence: 70,
      personality: { loyalty: 50, ambition: 50, stubbornness: 50 },
      retiredAt: null,
    });
    await f.db.collection("electedOfficials").insertOne({
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      nppId: blocked,
      characterId: null,
      isNPP: true,
    });

    const result = await processNpcJudicialAgency(f.db, { now: NOW, currentTurn: 10 });
    expect(result.nominationsCreated).toBe(1);
    const state = await readTerenaJudicialState(f.db);
    expect(state.nominations[0]?.nomineeId).toBe(f.ids.lawCandidate.toHexString());
  });

  it("runs the wired judiciary family inside the country election receipt lane", async () => {
    const f = fixture();
    await f.db
      .collection("gameState")
      .updateOne(
        { _id: "current" as never },
        { $set: { resetWorldId: "world-test", worldEpochId: "epoch-test" } }
      );
    const family = (TER_ELECTIONS.electionPhases ?? []).find(
      (row) => row.name === "terenaJudiciary"
    );
    expect(family?.transactional).toBe(true);
    const result = await runCountryElectionEntries([family!], NOW, 10, f.db);
    expect(result).toMatchObject({ families: 1, failed: [] });
    const state = await readTerenaJudicialState(f.db);
    expect(state.nominations).toHaveLength(1);
    const receipt = await f.db
      .collection("bankMoneyMoves")
      .findOne({ _id: "source-value:world-test:country-elections:terenaJudiciary:10" as never });
    expect(receipt).toMatchObject({ kind: "turn-value-settlement", status: "applied" });
  });
});
