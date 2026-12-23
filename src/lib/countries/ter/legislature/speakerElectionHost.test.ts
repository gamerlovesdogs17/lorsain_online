import { describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import type { Bill } from "@/lib/db/types/legislation";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { processTerenaSpeakerLifecycle, type SpeakerElectionRecord } from "./speakerElectionHost";
import {
  castTerenaSpeakerBallot,
  nominateSelfForTerenaSpeaker,
  withdrawTerenaSpeakerCandidacy,
} from "./speakerElectionCommands";
import { readTerenaSpeakerElection } from "./speakerElectionRead";
import { loadTerenaAssemblySpeaker } from "./speakerView";
import { scheduleTerenaBill, seatedTerenaSpeaker } from "./scheduling";
import type { Db } from "mongodb";

vi.mock("@/lib/turn/billLifecycle/lifecycleHelpers", () => ({ notifyBillsVoteOpen: vi.fn() }));

const PARTIES = [
  { seq: 1, name: "Labour Party", economicPosition: -1.2, socialPosition: -0.4 },
  { seq: 2, name: "National Union", economicPosition: 1.2, socialPosition: 0.4 },
  { seq: 3, name: "Civic Reform Party", economicPosition: 0, socialPosition: -1.2 },
];
const AXES: Record<string, { economic: number; social: number }> = {
  "1": { economic: -3, social: -1 },
  "2": { economic: 3, social: 1 },
  "3": { economic: 0, social: -3 },
};
const TERM = {
  pollDate: "2026-05-10",
  assumptionDate: "2026-06-01",
  termEnd: "2030-06-01",
  cycle: 2026,
  status: "sitting" as const,
};

interface MemberFixture {
  identity: string;
  name: string;
  party: string;
  isNPP: boolean;
  officeId: ObjectId;
  nppId: ObjectId | null;
  characterId: ObjectId | null;
}

function seedWorld(
  options: {
    partySeats?: Record<string, number>;
    humanByParty?: Record<string, number>;
    totalSeats?: number;
  } = {}
) {
  const partySeats = options.partySeats ?? { "1": 4, "2": 4, "3": 3 };
  const humanByParty = options.humanByParty ?? {};
  const totalSeats = options.totalSeats ?? Object.values(partySeats).reduce((a, b) => a + b, 0);
  const { db, memory } = createTransactionalMemoryDb();
  const now = new Date("2028-01-01T00:00:00Z");
  memory.seed(
    "politicalParties",
    PARTIES.map((party) => ({
      _id: new ObjectId(),
      countryId: "TER",
      sequentialId: party.seq,
      name: party.name,
      abbreviation: party.name.slice(0, 3),
      color: "#336699",
      economicPosition: party.economicPosition,
      socialPosition: party.socialPosition,
      chairId: null,
      viceChairId: null,
      treasurerId: null,
      committeeIds: [],
      memberCount: 10,
      isDefault: true,
      createdBy: null,
      treasury: 0,
      nationalTaxRate: 0,
      politicalStrength: 0,
    }))
  );
  const members: MemberFixture[] = [];
  const npps: Record<string, unknown>[] = [];
  const characters: Record<string, unknown>[] = [];
  const mandates: Record<string, unknown>[] = [];
  const axes = AXES;
  let index = 0;
  for (const party of Object.keys(partySeats)) {
    const total = partySeats[party]!;
    const humans = humanByParty[party] ?? 0;
    for (let seat = 0; seat < total; seat += 1) {
      index += 1;
      const axis = axes[party] ?? { economic: 0, social: 0 };
      if (seat < humans) {
        const characterId = new ObjectId();
        const name = `Human ${party} ${index}`;
        characters.push({
          _id: characterId,
          countryId: "TER",
          name,
          sequentialId: 200 + index,
          party,
          homeState: "P01",
          policies: axis,
          politicalInfluence: 25,
          favorability: 60,
          createdAt: now,
        });
        const officeId = new ObjectId();
        mandates.push({
          _id: officeId,
          countryId: "TER",
          officeType: "terAssembly",
          state: "P01",
          constituencyId: "C001",
          characterId,
          nppId: null,
          characterName: name,
          party,
          isNPP: false,
          seatsHeld: 1,
          electedAt: new Date("2026-06-01T00:00:00Z"),
          termEnds: new Date("2030-06-01T00:00:00Z"),
          terenaAssemblyTerm: TERM,
          createdAt: now,
          updatedAt: now,
        });
        members.push({
          identity: `player:${characterId.toHexString()}`,
          name,
          party,
          isNPP: false,
          officeId,
          nppId: null,
          characterId,
        });
      } else {
        const nppId = new ObjectId();
        const name = `NPP ${party} ${index}`;
        const strategicPreference =
          index % 3 === 0
            ? "institutional_operator"
            : index % 3 === 1
              ? "coalition_builder"
              : "principled_campaigner";
        npps.push({
          _id: nppId,
          countryId: "TER",
          name,
          sequentialId: 100 + index,
          party,
          homeState: "P01",
          retiredAt: null,
          politicalInfluence: 20 + (index % 5) * 5,
          favorability: 50 + (index % 4) * 4,
          policies: axis,
          politicalProfile: {
            version: 1,
            ambitions: [],
            policyPriorities: [],
            careerObjective: "assembly",
            institutionalLoyalty: 65,
            factionLoyalty: 50,
            strategicPreference,
            memories: [],
            recentActivities: [],
          },
          personality: { loyalty: 60, ambition: 50, stubbornness: 35 },
          createdAt: now,
          generatedAt: now,
        });
        const officeId = new ObjectId();
        mandates.push({
          _id: officeId,
          countryId: "TER",
          officeType: "terAssembly",
          state: "P01",
          constituencyId: "C001",
          characterId: null,
          nppId,
          characterName: name,
          party,
          isNPP: true,
          seatsHeld: 1,
          electedAt: new Date("2026-06-01T00:00:00Z"),
          termEnds: new Date("2030-06-01T00:00:00Z"),
          terenaAssemblyTerm: TERM,
          createdAt: now,
          updatedAt: now,
        });
        members.push({
          identity: `npp:${nppId.toHexString()}`,
          name,
          party,
          isNPP: true,
          officeId,
          nppId,
          characterId: null,
        });
      }
    }
  }
  memory.seed("npps", npps);
  memory.seed("characters", characters);
  memory.seed("electedOfficials", mandates);
  memory.seed("gameState", [
    { _id: "current", preset: "2028-default", startingYear: 2028, currentTurn: 1 },
  ]);
  memory.seed("countryGameStates", [{ _id: "TER", countryId: "TER" }]);
  return { db, memory, members, totalSeats, now };
}

async function addSpeaker(
  db: Db,
  member: MemberFixture,
  options: { term?: Record<string, unknown> } = {}
) {
  const id = new ObjectId();
  await db.collection("electedOfficials").insertOne({
    _id: id,
    countryId: "TER",
    officeType: "speaker",
    state: "P01",
    constituencyId: "C001",
    characterId: member.isNPP ? null : member.characterId,
    nppId: member.isNPP ? member.nppId : null,
    characterName: member.name,
    party: member.party,
    isNPP: member.isNPP,
    seatsHeld: 0,
    electedAt: new Date("2026-06-01T00:00:00Z"),
    termEnds: new Date("2030-06-01T00:00:00Z"),
    ...(options.term ? { terenaSpeakerTerm: options.term } : {}),
    createdAt: new Date("2026-06-01T00:00:00Z"),
    updatedAt: new Date("2026-06-01T00:00:00Z"),
  });
  return id;
}

async function step(
  db: Db,
  turn: number,
  totalSeats: number,
  options: {
    civilDate?: string;
    regularAssumption?: {
      cycle: number;
      termEnd: string;
      assumptionDate: string;
      assumedTurn: number;
    };
  } = {}
) {
  return processTerenaSpeakerLifecycle(db, {
    now: new Date(Date.UTC(2030, 5, 1) + (turn - 115) * 86_400_000),
    currentTurn: turn,
    civilDate: options.civilDate ?? "2029-01-01",
    totalSeats,
    regularAssumption: options.regularAssumption ?? null,
  });
}

async function speakerElectionDoc(db: Db): Promise<SpeakerElectionRecord | null> {
  return (await db
    .collection("elections")
    .findOne(
      { countryId: "TER", electionType: "terSpeaker" },
      { sort: { openedTurn: -1 } }
    )) as SpeakerElectionRecord | null;
}

async function runElection(
  db: Db,
  startTurn: number,
  totalSeats: number,
  options: { turns?: number } = {}
) {
  const turns = options.turns ?? 6;
  for (let offset = 1; offset <= turns; offset += 1) {
    await step(db, startTurn + offset, totalSeats, { civilDate: "2029-03-01" });
  }
}

describe("native Terena Speaker election lifecycle", () => {
  it("regular transition, defeated incumbent, contested runoff, scheduling and history", async () => {
    const f = seedWorld();
    const oldSpeaker = f.members[0]!;
    const oldSpeakerOfficeId = await addSpeaker(f.db, oldSpeaker);
    // The incumbent lost the C001 Assembly seat at the regular election.
    await f.db
      .collection("electedOfficials")
      .updateOne({ _id: oldSpeaker.officeId }, { $set: { seatsHeld: 0 } });

    const opened = await step(f.db, 115, f.totalSeats, {
      civilDate: "2030-06-01",
      regularAssumption: {
        cycle: 2030,
        termEnd: "2034-06-01",
        assumptionDate: "2030-06-01",
        assumedTurn: 115,
      },
    });
    expect(opened.vacancies).toBe(1);
    expect(opened.opened).toBe(1);
    const oldRow = await f.db.collection("electedOfficials").findOne({ _id: oldSpeakerOfficeId });
    expect(oldRow?.vacatedAt).toBeInstanceOf(Date);
    expect(oldRow?.vacancyReason).toBe("lost-mandate");
    expect(oldRow?.terenaSpeakerTerm?.status).toBe("ended");
    const election = await speakerElectionDoc(f.db);
    expect(election?.terenaSpeakerElection).toMatchObject({
      stage: "nominating",
      reason: "regular",
      termCycle: 2030,
      termEnd: "2034-06-01",
    });
    expect(election?.terenaSpeakerElection.proceduralOfficer?.identity).not.toBe(
      oldSpeaker.identity
    );
    const candidates = await f.db
      .collection("electionCandidates")
      .find({ electionId: election!._id, status: "active" })
      .toArray();
    expect(candidates).toHaveLength(3);
    expect(
      candidates.every((row) => row.terenaSpeakerCandidacy?.nominatedBy === "party_caucus")
    ).toBe(true);
    expect(election?.terenaSpeakerElection.partyPositions).toHaveLength(3);

    // Replaying the same turn does not open a second election or duplicate candidates.
    const replay = await step(f.db, 115, f.totalSeats, {
      civilDate: "2030-06-01",
      regularAssumption: {
        cycle: 2030,
        termEnd: "2034-06-01",
        assumptionDate: "2030-06-01",
        assumedTurn: 115,
      },
    });
    expect(replay.opened).toBe(0);
    expect(await f.db.collection("elections").countDocuments({ electionType: "terSpeaker" })).toBe(
      1
    );
    expect(await f.db.collection("electionCandidates").countDocuments()).toBe(3);

    await step(f.db, 116, f.totalSeats, { civilDate: "2030-06-05" });
    expect((await speakerElectionDoc(f.db))?.terenaSpeakerElection.stage).toBe("nominating");

    await step(f.db, 117, f.totalSeats, { civilDate: "2030-06-10" });
    let state = (await speakerElectionDoc(f.db))!.terenaSpeakerElection;
    expect(state.stage).toBe("voting");
    expect(Object.keys(state.ballots)).toHaveLength(10);
    expect(Object.values(state.ballots).every((ballot) => ballot.castBy === "npp")).toBe(true);
    expect(state.rounds).toHaveLength(1);
    // Interrupted processing after voting opens keeps the same ballots.
    await step(f.db, 117, f.totalSeats, { civilDate: "2030-06-10" });
    state = (await speakerElectionDoc(f.db))!.terenaSpeakerElection;
    expect(Object.keys(state.ballots)).toHaveLength(10);
    expect(state.rounds).toHaveLength(1);

    const round1 = await step(f.db, 118, f.totalSeats, { civilDate: "2030-06-15" });
    state = (await speakerElectionDoc(f.db))!.terenaSpeakerElection;
    expect(round1.completed).toBe(0);
    expect(state.stage).toBe("runoff");
    expect(state.rounds).toHaveLength(2);
    expect(state.rounds[0]?.outcome).toBe("runoff");
    expect(state.rounds[1]?.candidateIds.length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(state.ballots)).toHaveLength(10);
    expect(state.partyPositions.some((position) => position.round === 2)).toBe(true);

    const round2 = await step(f.db, 119, f.totalSeats, { civilDate: "2030-06-20" });
    expect(round2.completed).toBe(1);
    state = (await speakerElectionDoc(f.db))!.terenaSpeakerElection;
    expect(state.stage).toBe("completed");
    expect(state.winnerName).toBeTruthy();
    expect(state.winnerParty).toBe("2");
    expect(state.winnerIdentity).toBeTruthy();
    const winnerMember = f.members.find((member) => member.identity === state.winnerIdentity)!;
    expect(winnerMember.isNPP).toBe(true);

    const speakerRows = await f.db
      .collection("electedOfficials")
      .find({ countryId: "TER", officeType: "speaker" })
      .toArray();
    expect(speakerRows).toHaveLength(2);
    const activeRow = speakerRows.find((row) => !row.vacatedAt)!;
    expect(activeRow.nppId?.equals(winnerMember.nppId!)).toBe(true);
    expect(activeRow.terenaSpeakerTerm).toMatchObject({
      status: "sitting",
      cycle: 2030,
      termEnd: "2034-06-01",
    });
    const speaker = await loadTerenaAssemblySpeaker(f.db);
    expect(speaker?.characterName).toBe(winnerMember.name);
    expect(speaker?.party).toBe("National Union");
    expect(await seatedTerenaSpeaker(f.db, "npp")).not.toBeNull();
    expect(await seatedTerenaSpeaker(f.db, "character")).toBeNull();

    // Subsequent legislative scheduling is lawful only for the newly elected Speaker.
    const billId = new ObjectId();
    const bill = {
      _id: billId,
      countryId: "TER",
      status: "proposed",
      originChamber: "terAssembly",
      currentChamber: "terAssembly",
      floorLeadershipGate: true,
      votes: {},
      votesFor: 0,
      votesAgainst: 0,
      votesAbstain: 0,
      title: "Appropriations renewal",
    } as unknown as Bill;
    await f.db.collection("bills").insertOne(bill);
    const denied = await scheduleTerenaBill(f.db, {
      billId,
      actorId: oldSpeaker.nppId!,
      actorKind: "npp",
      now: f.now,
      turn: 120,
    });
    expect(denied.status).toBe(403);
    const scheduled = await scheduleTerenaBill(f.db, {
      billId,
      actorId: winnerMember.nppId!,
      actorKind: "npp",
      now: f.now,
      turn: 120,
    });
    expect(scheduled.status).toBe(200);

    const read = await readTerenaSpeakerElection(f.db, { currentTurn: 120 });
    expect(read.currentSpeaker?.characterName).toBe(winnerMember.name);
    expect(read.activeElection).toBeNull();
    expect(read.latestCompletedElection?.winnerName).toBe(winnerMember.name);
    expect(read.history.speakers).toHaveLength(2);
    expect(read.history.speakers.filter((entry) => entry.current)).toHaveLength(1);
    expect(read.history.elections).toHaveLength(1);
  });

  it("requires a fresh election when a re-elected incumbent Speaker's Assembly term begins", async () => {
    const f = seedWorld({ partySeats: { "1": 5, "2": 2, "3": 2 }, totalSeats: 9 });
    const incumbent = f.members[0]!;
    await addSpeaker(f.db, incumbent);

    const opened = await step(f.db, 115, f.totalSeats, {
      civilDate: "2030-06-01",
      regularAssumption: {
        cycle: 2030,
        termEnd: "2034-06-01",
        assumptionDate: "2030-06-01",
        assumedTurn: 115,
      },
    });
    expect(opened.vacancies).toBe(1);
    expect(opened.opened).toBe(1);
    const election = await speakerElectionDoc(f.db);
    expect(election?.terenaSpeakerElection.reason).toBe("regular");
    const candidates = await f.db
      .collection("electionCandidates")
      .find({ electionId: election!._id, status: "active" })
      .toArray();
    const incumbentCandidate = candidates.find(
      (row) => row.terenaSpeakerCandidacy?.identity === incumbent.identity
    );
    expect(incumbentCandidate).toBeTruthy();
    expect(incumbentCandidate?.terenaSpeakerCandidacy?.nominatedBy).toBe("party_caucus");

    await step(f.db, 117, f.totalSeats, { civilDate: "2030-06-10" });
    const completed = await step(f.db, 118, f.totalSeats, { civilDate: "2030-06-15" });
    expect(completed.completed).toBe(1);
    const state = (await speakerElectionDoc(f.db))!.terenaSpeakerElection;
    expect(state.winnerIdentity).toBe(incumbent.identity);
    expect(state.rounds[0]?.outcome).toBe("elected");
    const active = await f.db
      .collection("electedOfficials")
      .find({ countryId: "TER", officeType: "speaker", vacatedAt: { $exists: false } })
      .toArray();
    expect(active).toHaveLength(1);
    expect(active[0]?.terenaSpeakerTerm?.cycle).toBe(2030);
    expect(active[0]?._id.equals(incumbent.officeId)).toBe(false);
  });

  it.each(["death", "retirement"] as const)(
    "midterm Speaker %s triggers a replacement election and ends authority immediately",
    async (kind) => {
      const f = seedWorld();
      const speaker = f.members[0]!;
      await addSpeaker(f.db, speaker);
      const replacement = {
        _id: new ObjectId(),
        countryId: "TER",
        name: "Replacement member",
        sequentialId: 999,
        party: speaker.party,
        homeState: "P01",
        retiredAt: null,
        politicalInfluence: 18,
        favorability: 54,
        policies: AXES[speaker.party],
        personality: { loyalty: 60, ambition: 50, stubbornness: 35 },
        createdAt: f.now,
        generatedAt: f.now,
      };
      await f.db.collection("npps").insertOne(replacement);
      await f.db
        .collection("npps")
        .updateOne(
          { _id: speaker.nppId! },
          { $set: { retiredAt: f.now, terenaDepartureKind: kind } }
        );
      // Mortality carries the Assembly seat row to a successor but not the chair.
      await f.db
        .collection("electedOfficials")
        .updateOne(
          { _id: speaker.officeId },
          { $set: { nppId: replacement._id, characterName: replacement.name } }
        );
      expect(await seatedTerenaSpeaker(f.db, "npp")).toBeNull();

      const result = await step(f.db, 20, f.totalSeats, { civilDate: "2029-01-01" });
      expect(result.vacancies).toBe(1);
      expect(result.opened).toBe(1);
      const election = await speakerElectionDoc(f.db);
      expect(election?.terenaSpeakerElection).toMatchObject({
        reason: kind,
        stage: "nominating",
      });
      const oldRow = await f.db
        .collection("electedOfficials")
        .findOne({ countryId: "TER", officeType: "speaker", vacancyReason: kind });
      expect(oldRow?.vacatedAt).toBeInstanceOf(Date);
      expect(oldRow?.terenaSpeakerTerm).toMatchObject({ status: "ended", endedReason: kind });
      const candidates = await f.db
        .collection("electionCandidates")
        .find({ electionId: election!._id, status: "active" })
        .toArray();
      expect(
        candidates.some((row) => row.terenaSpeakerCandidacy?.identity === speaker.identity)
      ).toBe(false);
      expect(candidates).toHaveLength(3);
      expect(candidates.some((row) => row.party === speaker.party)).toBe(true);

      await runElection(f.db, 20, f.totalSeats, { turns: 4 });
      const current = await loadTerenaAssemblySpeaker(f.db);
      expect(current).not.toBeNull();
      expect(current?.characterName).not.toBe(speaker.name);
    }
  );

  it("replaces a Speaker whose duties are suspended as Acting President and excludes the suspended member", async () => {
    const f = seedWorld();
    const speaker = f.members[0]!;
    await addSpeaker(f.db, speaker);
    const suspension = { receiptId: "vacancy-1", holderIdentity: speaker.identity };
    await f.db
      .collection("electedOfficials")
      .updateMany(
        { countryId: "TER", nppId: speaker.nppId! },
        { $set: { terenaDutySuspension: suspension } }
      );

    const result = await step(f.db, 30, f.totalSeats, { civilDate: "2029-02-01" });
    expect(result.vacancies).toBe(1);
    expect(result.opened).toBe(1);
    const election = await speakerElectionDoc(f.db);
    expect(election?.terenaSpeakerElection).toMatchObject({
      reason: "suspension",
      stage: "nominating",
    });
    expect(election?.terenaSpeakerElection.proceduralOfficer?.identity).toBeTruthy();
    expect(election?.terenaSpeakerElection.proceduralOfficer?.identity).not.toBe(speaker.identity);
    const oldRow = await f.db
      .collection("electedOfficials")
      .findOne({ countryId: "TER", officeType: "speaker" });
    expect(oldRow?.vacancyReason).toBe("suspension");

    await step(f.db, 32, f.totalSeats, { civilDate: "2029-02-10" });
    let state = (await speakerElectionDoc(f.db))!.terenaSpeakerElection;
    expect(state.stage).toBe("voting");
    expect(Object.keys(state.ballots)).toHaveLength(10);
    expect(state.ballots[speaker.identity]).toBeUndefined();
    const candidateDocs = await f.db
      .collection("electionCandidates")
      .find({ electionId: election!._id })
      .toArray();
    expect(
      candidateDocs.some((row) => row.terenaSpeakerCandidacy?.identity === speaker.identity)
    ).toBe(false);

    await step(f.db, 33, f.totalSeats, { civilDate: "2029-02-15" });
    await step(f.db, 34, f.totalSeats, { civilDate: "2029-02-20" });
    state = (await speakerElectionDoc(f.db))!.terenaSpeakerElection;
    expect(state.stage).toBe("completed");
    const current = await loadTerenaAssemblySpeaker(f.db);
    expect(current).not.toBeNull();
    expect(current?.characterName).not.toBe(speaker.name);
    expect(await seatedTerenaSpeaker(f.db, "npp")).not.toBeNull();

    // Restoring the former Speaker's Assembly duties does not restore the chair.
    await f.db
      .collection("electedOfficials")
      .updateMany(
        { countryId: "TER", nppId: speaker.nppId! },
        { $unset: { terenaDutySuspension: "" } }
      );
    const afterRestore = await loadTerenaAssemblySpeaker(f.db);
    expect(afterRestore?.characterName).toBe(current?.characterName);
    const former = await f.db.collection("electedOfficials").findOne({ _id: oldRow!._id });
    expect(former?.terenaSpeakerTerm?.status).toBe("ended");
  });

  it("keeps human nomination and ballot control in a mixed human/NPP Assembly", async () => {
    const f = seedWorld({ humanByParty: { "1": 1 } });
    const human = f.members.find((member) => !member.isNPP)!;
    const outsiderId = new ObjectId();
    await f.db.collection("characters").insertOne({
      _id: outsiderId,
      countryId: "TER",
      name: "Not a member",
      sequentialId: 999,
      party: "1",
      homeState: "P01",
      policies: AXES["1"],
      politicalInfluence: 10,
      favorability: 50,
      createdAt: f.now,
    });

    const opened = await step(f.db, 10, f.totalSeats, { civilDate: "2028-06-01" });
    expect(opened.opened).toBe(1);
    const election = await speakerElectionDoc(f.db);
    expect(election?.terenaSpeakerElection.stage).toBe("nominating");
    const initialCandidates = await f.db
      .collection("electionCandidates")
      .find({ electionId: election!._id, status: "active" })
      .toArray();
    expect(initialCandidates).toHaveLength(3);
    expect(
      initialCandidates.some((row) => row.terenaSpeakerCandidacy?.identity === human.identity)
    ).toBe(false);

    const denied = await nominateSelfForTerenaSpeaker(f.db, {
      characterId: outsiderId,
      now: f.now,
      currentTurn: 10,
    });
    expect(denied.status).toBe(403);

    const nominated = await nominateSelfForTerenaSpeaker(f.db, {
      characterId: human.characterId!,
      now: f.now,
      currentTurn: 10,
    });
    expect(nominated.status).toBe(200);
    const humanCandidateId = new ObjectId(String(nominated.body.candidateId));
    const activeCandidates = await f.db
      .collection("electionCandidates")
      .find({ electionId: election!._id, status: "active" })
      .toArray();
    expect(activeCandidates).toHaveLength(4);
    expect(
      activeCandidates.find((row) => row._id.equals(humanCandidateId))?.terenaSpeakerCandidacy
    ).toMatchObject({ identity: human.identity, nominatedBy: "self" });

    const withdrawn = await withdrawTerenaSpeakerCandidacy(f.db, {
      characterId: human.characterId!,
      now: f.now,
      currentTurn: 11,
    });
    expect(withdrawn.status).toBe(200);
    const renominated = await nominateSelfForTerenaSpeaker(f.db, {
      characterId: human.characterId!,
      now: f.now,
      currentTurn: 11,
    });
    expect(renominated.status).toBe(200);
    const humanCandidate2 = new ObjectId(String(renominated.body.candidateId));

    await step(f.db, 12, f.totalSeats, { civilDate: "2028-06-10" });
    let state = (await speakerElectionDoc(f.db))!.terenaSpeakerElection;
    expect(state.stage).toBe("voting");
    expect(Object.keys(state.ballots)).toHaveLength(10);
    expect(state.ballots[human.identity]).toBeUndefined();
    expect(state.rounds[0]?.candidateIds).toContain(humanCandidate2.toHexString());

    const badVote = await castTerenaSpeakerBallot(f.db, {
      characterId: human.characterId!,
      candidateId: humanCandidateId, // withdrawn candidacy
      now: f.now,
      currentTurn: 12,
    });
    expect(badVote.status).toBe(409);

    const otherCandidate = activeCandidates.find((row) => !row._id.equals(humanCandidateId))!;
    const firstVote = await castTerenaSpeakerBallot(f.db, {
      characterId: human.characterId!,
      candidateId: otherCandidate._id,
      now: f.now,
      currentTurn: 12,
    });
    expect(firstVote.status).toBe(200);
    const changedVote = await castTerenaSpeakerBallot(f.db, {
      characterId: human.characterId!,
      candidateId: humanCandidate2,
      now: f.now,
      currentTurn: 12,
    });
    expect(changedVote.status).toBe(200);
    state = (await speakerElectionDoc(f.db))!.terenaSpeakerElection;
    expect(state.ballots[human.identity]).toMatchObject({
      candidateId: humanCandidate2.toHexString(),
      castBy: "human",
    });
    expect(Object.keys(state.ballots)).toHaveLength(11);

    await step(f.db, 13, f.totalSeats, { civilDate: "2028-06-15" });
    state = (await speakerElectionDoc(f.db))!.terenaSpeakerElection;
    expect(state.rounds[0]?.ballotsCast).toBe(11);
    expect(state.rounds[0]?.votes[humanCandidate2.toHexString()]).toBe(1);
    if (state.stage === "runoff") {
      expect(state.ballots[human.identity]).toBeUndefined();
      expect(Object.keys(state.ballots)).toHaveLength(10);
      await step(f.db, 14, f.totalSeats, { civilDate: "2028-06-20" });
      state = (await speakerElectionDoc(f.db))!.terenaSpeakerElection;
      expect(state.stage).toBe("completed");
      expect(state.ballots[human.identity]).toBeUndefined();
    }
  });

  it("extends a no-quorum ballot, voids it after safeguards, and opens a fresh writ without appointing anyone", async () => {
    const f = seedWorld({
      partySeats: { "1": 5 },
      humanByParty: { "1": 5 },
      totalSeats: 11,
    });
    const human = f.members[0]!;
    const opened = await step(f.db, 1, f.totalSeats, { civilDate: "2028-06-01" });
    expect(opened.opened).toBe(1);
    const nominated = await nominateSelfForTerenaSpeaker(f.db, {
      characterId: human.characterId!,
      now: f.now,
      currentTurn: 1,
    });
    expect(nominated.status).toBe(200);
    const candidateId = new ObjectId(String(nominated.body.candidateId));

    await step(f.db, 3, f.totalSeats, { civilDate: "2028-06-10" });
    let state = (await speakerElectionDoc(f.db))!.terenaSpeakerElection;
    expect(state.stage).toBe("voting");
    expect(Object.keys(state.ballots)).toHaveLength(0);
    const vote = await castTerenaSpeakerBallot(f.db, {
      characterId: human.characterId!,
      candidateId,
      now: f.now,
      currentTurn: 3,
    });
    expect(vote.status).toBe(200);

    await step(f.db, 4, f.totalSeats, { civilDate: "2028-06-15" });
    state = (await speakerElectionDoc(f.db))!.terenaSpeakerElection;
    expect(state.stage).toBe("voting");
    expect(state.noQuorumExtensions).toBe(1);
    expect(state.rounds[0]?.outcome).toBe("no-quorum");

    for (const turn of [5, 6, 7]) {
      await step(f.db, turn, f.totalSeats, { civilDate: "2028-06-20" });
    }
    const failedDoc = await speakerElectionDoc(f.db);
    expect(failedDoc?.status).toBe("cancelled");
    expect(failedDoc?.terenaSpeakerElection.stage).toBe("failed");
    expect(failedDoc?.terenaSpeakerElection.terminationReason).toBe("no-quorum");
    expect(
      await f.db
        .collection("electedOfficials")
        .countDocuments({ countryId: "TER", officeType: "speaker" })
    ).toBe(0);
    expect(await loadTerenaAssemblySpeaker(f.db)).toBeNull();

    const fresh = await step(f.db, 8, f.totalSeats, { civilDate: "2028-07-01" });
    expect(fresh.opened).toBe(1);
    const docs = await f.db
      .collection("elections")
      .find({ countryId: "TER", electionType: "terSpeaker" })
      .sort({ openedTurn: 1 })
      .toArray();
    expect(docs).toHaveLength(2);
    expect(docs[1]?.status).toBe("active");
    expect(docs[1]?.terenaSpeakerElection.stage).toBe("nominating");
  });
});
