import { describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import geography from "../data/terena_geography.json";
import { terenaCivilDateTurn } from "../rules/presidentialElection";
import { processTerenaAssemblyLifecycle } from "./assemblyLifecycleHost";

vi.mock("@/lib/news", () => ({
  createSystemNewsPost: vi.fn().mockResolvedValue(undefined),
}));

const DISTRICTS = geography.constituencies as readonly {
  id: string;
  seats: number;
  plurality_province_id: string;
}[];

function fixture() {
  const { db, memory } = createTransactionalMemoryDb();
  Object.assign(db, { databaseName: "lorsain-2-test-terena-continuity-assembly" });
  Object.assign(db.client, { options: { hosts: [{ host: "127.0.0.1" }] } });
  const now = new Date("2028-01-01T00:00:00Z");
  const term = {
    pollDate: "2026-05-10",
    assumptionDate: "2026-06-01",
    termEnd: "2030-06-01",
    cycle: 2026,
    status: "sitting",
  };
  const officials = DISTRICTS.flatMap((district) =>
    Array.from({ length: district.seats }, (_, index) => ({
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      state: district.plurality_province_id,
      constituencyId: district.id,
      characterId: null,
      nppId: new ObjectId(),
      characterName: `${district.id} member ${index + 1}`,
      party: String((index % 3) + 1),
      isNPP: true,
      seatsHeld: 1,
      electedAt: new Date("2026-06-01T00:00:00Z"),
      termEnds: new Date("2030-06-01T00:00:00Z"),
      terenaAssemblyTerm: term,
      createdAt: now,
      updatedAt: now,
    }))
  );
  memory.seed("gameState", [
    {
      _id: "current",
      preset: "2028-default",
      startingYear: 2028,
      currentTurn: 1,
      preIterationTurns: 0,
    },
  ]);
  memory.seed("countryGameStates", [{ _id: "TER", countryId: "TER" }]);
  memory.seed("electedOfficials", officials);
  return { db, memory, now, officials };
}

describe("native Terena Assembly lifecycle", () => {
  it("schedules 48 regular elections, certifies a completed count, and seats successors on June 1", async () => {
    const f = fixture();
    const first = await processTerenaAssemblyLifecycle(f.db, f.now, 1);
    expect(first.regularElectionsScheduled).toBe(48);
    const elections = await f.db
      .collection("elections")
      .find({ electionType: "terAssembly" })
      .toArray();
    expect(elections).toHaveLength(48);
    const speakerElection = await f.db
      .collection("elections")
      .findOne({ electionType: "terSpeaker" });
    expect(speakerElection?.terenaSpeakerElection?.stage).toBe("nominating");
    const c001 = elections.find((row) => row.state === "C001")!;
    expect(c001.totalSeats).toBe(9);
    expect(c001.terenaAssemblyMandate).toMatchObject({
      pollDate: "2030-05-12",
      assumptionDate: "2030-06-01",
      termEnd: "2034-06-01",
    });

    const candidateIds = Array.from({ length: 9 }, () => new ObjectId());
    const candidateDocs = candidateIds.map((id, index) => ({
      _id: id,
      electionId: c001._id,
      countryId: "TER",
      isNPP: true,
      nppId: new ObjectId(),
      characterId: id,
      characterName: `New C001 member ${index + 1}`,
      party: String(index + 1),
      constituencyId: "C001",
      status: "active",
      support: 50,
      enteredAt: f.now,
    }));
    f.memory.seed("electionCandidates", candidateDocs);
    f.memory.seed("electionVoteTallies", [
      {
        _id: new ObjectId(),
        electionId: c001._id,
        state: "C001",
        countingMethod: "pr_stv",
        finalized: false,
        updatedAt: f.now,
        totalVotes: Object.fromEntries(candidateIds.map((id) => [id.toHexString(), 100])),
        candidateNames: Object.fromEntries(
          candidateDocs.map((row) => [row._id.toHexString(), row.characterName])
        ),
        candidateParties: Object.fromEntries(
          candidateDocs.map((row) => [row._id.toHexString(), row.party])
        ),
        turnSnapshots: [],
        rankedBallots: candidateIds.map((id) => ({
          preferences: [id.toHexString()],
          weight: 100,
        })),
      },
    ]);

    const pollTurn = Math.ceil(terenaCivilDateTurn("2030-05-12", 2028));
    const poll = await processTerenaAssemblyLifecycle(f.db, f.now, pollTurn);
    expect(poll.certifications).toBe(1);
    expect(poll.assumptions).toBe(0);
    expect(
      await f.db.collection("electedOfficials").countDocuments({
        officeType: "terAssembly",
        constituencyId: "C001",
        characterName: /^New C001/,
      })
    ).toBe(0);
    expect(
      (await f.db.collection("elections").findOne({ _id: c001._id }))?.terenaAssemblyMandate
        ?.certification?.seatsFilled
    ).toBe(9);

    const assumptionTurn = Math.ceil(terenaCivilDateTurn("2030-06-01", 2028));
    const assumed = await processTerenaAssemblyLifecycle(f.db, f.now, assumptionTurn);
    expect(assumed.assumptions).toBe(9);
    const c001After = await f.db
      .collection("electedOfficials")
      .find({ officeType: "terAssembly", constituencyId: "C001" })
      .toArray();
    expect(c001After.filter((row) => row.characterName?.startsWith("New C001"))).toHaveLength(9);
    expect(c001After.filter((row) => row.characterName?.startsWith("C001 member"))).toHaveLength(0);
    expect(
      (await f.db.collection("elections").findOne({ _id: c001._id }))?.terenaAssemblyMandate
        ?.assumedCount
    ).toBe(9);
    const successor = c001After.find((row) => row.characterName?.startsWith("New C001"));
    expect(successor?.terenaAssemblyTerm).toMatchObject({
      termEnd: "2034-06-01",
      cycle: 2030,
      status: "sitting",
    });
  });

  it("schedules a special remainder election after a resignation and seats its certified winner", async () => {
    const f = fixture();
    await processTerenaAssemblyLifecycle(f.db, f.now, 1);
    const victim = await f.db.collection("electedOfficials").findOne({
      officeType: "terAssembly",
      constituencyId: "C002",
    });
    await f.db.collection("electedOfficials").deleteOne({ _id: victim!._id });

    const vacancy = await processTerenaAssemblyLifecycle(f.db, f.now, 1);
    expect(vacancy.specialElectionsScheduled).toBe(1);
    expect(vacancy.vacanciesRecorded).toBe(1);
    const special = await f.db.collection("elections").findOne({
      electionType: "special_terAssembly",
      state: "C002",
    });
    expect(special).toBeTruthy();
    const secondVacancy = await processTerenaAssemblyLifecycle(f.db, f.now, 1);
    expect(secondVacancy.specialElectionsScheduled).toBe(0);

    const candidateIds = [new ObjectId(), new ObjectId()];
    f.memory.seed(
      "electionCandidates",
      candidateIds.map((id, index) => ({
        _id: id,
        electionId: special!._id,
        countryId: "TER",
        isNPP: true,
        nppId: new ObjectId(),
        characterId: id,
        characterName: index === 0 ? "Remainder winner" : "Remainder runner-up",
        party: String(index + 1),
        constituencyId: "C002",
        status: "active",
        support: 50,
        enteredAt: f.now,
      }))
    );
    f.memory.seed("electionVoteTallies", [
      {
        _id: new ObjectId(),
        electionId: special!._id,
        state: "C002",
        countingMethod: "pr_stv",
        finalized: false,
        updatedAt: f.now,
        totalVotes: {
          [candidateIds[0].toHexString()]: 60,
          [candidateIds[1].toHexString()]: 40,
        },
        candidateNames: {
          [candidateIds[0].toHexString()]: "Remainder winner",
          [candidateIds[1].toHexString()]: "Remainder runner-up",
        },
        candidateParties: {
          [candidateIds[0].toHexString()]: "1",
          [candidateIds[1].toHexString()]: "2",
        },
        turnSnapshots: [],
        rankedBallots: [
          { preferences: [candidateIds[0].toHexString()], weight: 60 },
          { preferences: [candidateIds[1].toHexString()], weight: 40 },
        ],
      },
    ]);
    const result = await processTerenaAssemblyLifecycle(f.db, f.now, special!.endTurn);
    expect(result.certifications).toBeGreaterThanOrEqual(1);
    expect(result.assumptions).toBeGreaterThanOrEqual(1);
    const winner = await f.db.collection("electedOfficials").findOne({
      officeType: "terAssembly",
      constituencyId: "C002",
      characterName: "Remainder winner",
    });
    expect(winner).toMatchObject({
      seatsHeld: 1,
      terenaAssemblyVacancy: expect.objectContaining({ status: "filled" }),
      terenaAssemblyTerm: expect.objectContaining({ termEnd: "2030-06-01" }),
    });
    expect(
      await f.db.collection("electedOfficials").countDocuments({
        officeType: "terAssembly",
        constituencyId: "C002",
        nppId: { $ne: null },
      })
    ).toBe(9);
  });

  it("fills a special remainder vacancy from native resident ballots and keeps sitting members", async () => {
    const f = fixture();
    const district = DISTRICTS.find((row) => row.id === "C002")!;
    const province = district.plurality_province_id;
    const residents = Array.from({ length: 9 }, (_, index) => ({
      _id: new ObjectId(),
      countryId: "TER",
      name: `C002 resident ${index + 1}`,
      party: String((index % 3) + 1),
      homeState: province,
      retiredAt: null,
    }));
    f.memory.seed("npps", residents);
    f.memory.seed("electedOfficials", [
      {
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "president",
        state: province,
        characterId: null,
        nppId: residents[0]._id,
        characterName: residents[0].name,
        party: residents[0].party,
        isNPP: true,
        seatsHeld: 1,
        electedAt: f.now,
        createdAt: f.now,
        updatedAt: f.now,
      },
    ]);
    const victim = await f.db
      .collection("electedOfficials")
      .findOne({ officeType: "terAssembly", constituencyId: "C002" });
    await f.db.collection("electedOfficials").deleteOne({ _id: victim!._id });
    const sittingBefore = await f.db
      .collection("electedOfficials")
      .find({ officeType: "terAssembly", constituencyId: "C002", nppId: { $ne: null } })
      .toArray();
    expect(sittingBefore).toHaveLength(8);

    const scheduled = await processTerenaAssemblyLifecycle(f.db, f.now, 1);
    expect(scheduled.specialElectionsScheduled).toBe(1);
    const special = await f.db
      .collection("elections")
      .findOne({ electionType: "special_terAssembly", state: "C002" });
    expect(special).toBeTruthy();
    const field = await f.db
      .collection("electionCandidates")
      .find({ electionId: special!._id, status: "active" })
      .toArray();
    expect(field).toHaveLength(2);
    expect(new Set(field.map((row) => row.party)).size).toBe(2);
    expect(field.some((row) => row.nppId?.equals(residents[0]._id))).toBe(false);
    const sittingDuringVacancy = await f.db
      .collection("electedOfficials")
      .find({ officeType: "terAssembly", constituencyId: "C002", nppId: { $ne: null } })
      .toArray();
    expect(sittingDuringVacancy.map((row) => row._id.toHexString()).sort()).toEqual(
      sittingBefore.map((row) => row._id.toHexString()).sort()
    );

    const result = await processTerenaAssemblyLifecycle(f.db, f.now, special!.endTurn);
    expect(result.certifications).toBe(1);
    expect(result.assumptions).toBe(1);
    const tally = await f.db
      .collection("electionVoteTallies")
      .findOne({ electionId: special!._id });
    expect(tally?.countingMethod).toBe("pr_stv");
    expect(tally?.finalized).toBe(true);
    expect(tally?.rankedBallots?.length).toBeGreaterThan(0);
    const filled = await f.db
      .collection("electedOfficials")
      .find({ officeType: "terAssembly", constituencyId: "C002" })
      .toArray();
    expect(filled).toHaveLength(9);
    const winner = filled.find((row) => !sittingBefore.some((old) => old._id.equals(row._id)));
    expect(winner?.nppId).toBeTruthy();
    expect(winner?.terenaAssemblyVacancy?.status).toBe("filled");
    expect(winner?.terenaAssemblyTerm).toMatchObject({
      termEnd: "2030-06-01",
      cycle: 2026,
      status: "sitting",
    });
    for (const old of sittingBefore)
      expect(filled.some((row) => row._id.equals(old._id))).toBe(true);
  });

  it("replaces a primary placeholder tally with the native ranked count for a special election", async () => {
    const f = fixture();
    const district = DISTRICTS.find((row) => row.id === "C002")!;
    const residents = Array.from({ length: 5 }, (_, index) => ({
      _id: new ObjectId(),
      countryId: "TER",
      name: `C002 placeholder-test resident ${index + 1}`,
      party: String((index % 3) + 1),
      homeState: district.plurality_province_id,
      retiredAt: null,
    }));
    f.memory.seed("npps", residents);
    const victim = await f.db
      .collection("electedOfficials")
      .findOne({ officeType: "terAssembly", constituencyId: "C002" });
    await f.db.collection("electedOfficials").deleteOne({ _id: victim!._id });

    const scheduled = await processTerenaAssemblyLifecycle(f.db, f.now, 1);
    expect(scheduled.specialElectionsScheduled).toBe(1);
    const special = await f.db
      .collection("elections")
      .findOne({ electionType: "special_terAssembly", state: "C002" });
    expect(special).toBeTruthy();
    f.memory.seed("electionVoteTallies", [
      {
        _id: new ObjectId(),
        electionId: special!._id,
        state: "C002",
        totalVotes: {},
        candidateNames: {},
        candidateParties: {},
        turnSnapshots: [],
        primaryResults: { seats: {} },
        finalized: false,
        createdAt: f.now,
        updatedAt: f.now,
      },
    ]);

    const result = await processTerenaAssemblyLifecycle(f.db, f.now, special!.endTurn);
    expect(result.certifications).toBe(1);
    expect(result.assumptions).toBe(1);
    const tallies = await f.db
      .collection("electionVoteTallies")
      .find({ electionId: special!._id })
      .toArray();
    expect(tallies).toHaveLength(1);
    expect(tallies[0]?.countingMethod).toBe("pr_stv");
    expect(tallies[0]?.finalized).toBe(true);
    expect(tallies[0]?.rankedBallots?.length).toBeGreaterThan(0);
    expect(tallies[0]?.primaryResults).toEqual({ seats: {} });
  });

  it("refuses to seat a winner who holds an incompatible office and leaves the seat vacant", async () => {
    const f = fixture();
    const victim = await f.db
      .collection("electedOfficials")
      .findOne({ officeType: "terAssembly", constituencyId: "C003" });
    await f.db.collection("electedOfficials").deleteOne({ _id: victim!._id });
    await processTerenaAssemblyLifecycle(f.db, f.now, 1);
    const special = await f.db
      .collection("elections")
      .findOne({ electionType: "special_terAssembly", state: "C003" });
    expect(special).toBeTruthy();
    const candidateId = new ObjectId();
    const incompatibleNppId = new ObjectId();
    await f.db.collection("electionCandidates").deleteMany({ electionId: special!._id });
    f.memory.seed("electionCandidates", [
      {
        _id: candidateId,
        electionId: special!._id,
        countryId: "TER",
        isNPP: true,
        nppId: incompatibleNppId,
        characterId: incompatibleNppId,
        characterName: "Sitting President",
        party: "1",
        constituencyId: "C003",
        status: "active",
        support: 50,
        enteredAt: f.now,
      },
    ]);
    f.memory.seed("electedOfficials", [
      {
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "president",
        state: "P01",
        characterId: null,
        nppId: incompatibleNppId,
        characterName: "Sitting President",
        party: "1",
        isNPP: true,
        seatsHeld: 1,
        electedAt: f.now,
        createdAt: f.now,
        updatedAt: f.now,
      },
    ]);
    f.memory.seed("electionVoteTallies", [
      {
        _id: new ObjectId(),
        electionId: special!._id,
        state: "C003",
        countingMethod: "pr_stv",
        finalized: false,
        updatedAt: f.now,
        totalVotes: { [candidateId.toHexString()]: 10 },
        candidateNames: { [candidateId.toHexString()]: "Sitting President" },
        candidateParties: { [candidateId.toHexString()]: "1" },
        turnSnapshots: [],
        rankedBallots: [{ preferences: [candidateId.toHexString()], weight: 10 }],
      },
    ]);
    const result = await processTerenaAssemblyLifecycle(f.db, f.now, special!.endTurn);
    const certified = await f.db.collection("elections").findOne({ _id: special!._id });
    expect(certified?.terenaAssemblyMandate?.certification?.seatsFilled).toBe(0);
    expect(certified?.terenaAssemblyMandate?.certification?.vacancies).toBe(1);
    expect(certified?.terenaAssemblyMandate?.certification?.winners).toEqual([]);
    expect(result.assumptions).toBe(0);
    const rows = await f.db
      .collection("electedOfficials")
      .find({ officeType: "terAssembly", constituencyId: "C003" })
      .toArray();
    expect(rows.some((row) => row.nppId?.equals(incompatibleNppId))).toBe(false);
    const vacant = rows.find((row) => !row.nppId && !row.characterId);
    expect(vacant).toBeTruthy();
    expect(vacant?.terenaAssemblyVacancy?.status).toBe("scheduled");
  });
});
