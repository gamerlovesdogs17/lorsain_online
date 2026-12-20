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
    const elections = await f.db.collection("elections").find({}).toArray();
    expect(elections).toHaveLength(48);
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
});
