import { describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { buildTerenaPresidentialMandate, terenaCivilDateTurn } from "../rules/presidentialElection";
import { processTerenaPresidentialTransition } from "./presidentialTransition";
import { resolveOneGeneralElection } from "@/lib/elections/resolution/generalResolution";
import type { Election } from "@/lib/db/types/election";

vi.mock("@/lib/analytics/officeTransitionAnalytics", () => ({ captureOfficeTransition: vi.fn() }));
vi.mock("@/lib/notifications", () => ({
  createNotifications: vi.fn(),
  createNotification: vi.fn(),
}));

function fixture() {
  const { db, memory } = createTransactionalMemoryDb();
  const now = new Date("2026-12-16T14:00:00Z");
  const incumbent = new ObjectId();
  const candidates = ["A", "B", "C"].map((name) => ({
    _id: new ObjectId(),
    nppId: new ObjectId(),
    name,
  }));
  const election = {
    _id: new ObjectId(),
    countryId: "TER",
    electionType: "president",
    state: "TER",
    cycle: 1,
    electionYear: 2028,
    totalSeats: 1,
    status: "completed",
    createdAt: now,
    updatedAt: now,
    terenaPresidentialMandate: buildTerenaPresidentialMandate("2028-10-14"),
  } as Election;
  const ids = candidates.map((c) => c._id.toHexString());
  memory.seed("gameState", [
    { _id: "current", preset: "2028-default", startingYear: 2028, currentTurn: 39 },
  ]);
  memory.seed("gameConfig", [{ _id: "default" }]);
  memory.seed("elections", [{ ...election }]);
  memory.seed(
    "electionCandidates",
    candidates.map((c) => ({
      _id: c._id,
      electionId: election._id,
      characterId: c.nppId,
      nppId: c.nppId,
      isNPP: true,
      characterName: c.name,
      party: "independent",
      status: "active",
      enteredAt: now,
    }))
  );
  memory.seed("npps", [
    {
      _id: incumbent,
      countryId: "TER",
      name: "Incumbent",
      retiredAt: null,
      currentOffice: { type: "president" },
      executiveTermsServed: { TER: 2 },
    },
    ...candidates.map((c) => ({
      _id: c.nppId,
      countryId: "TER",
      name: c.name,
      retiredAt: null,
      currentOffice: null,
      executiveTermsServed: { TER: 0 },
    })),
  ]);
  memory.seed("electedOfficials", [
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "president",
      nppId: incumbent,
      characterId: null,
      isNPP: true,
      termEnds: new Date("2029-01-20T00:00:00Z"),
    },
  ]);
  memory.seed("electionVoteTallies", [
    {
      _id: election._id,
      electionId: election._id,
      state: "TER",
      countingMethod: "pr_stv",
      finalized: false,
      updatedAt: now,
      totalVotes: { [ids[0]]: 40, [ids[1]]: 35, [ids[2]]: 25 },
      candidateNames: Object.fromEntries(candidates.map((c) => [c._id.toHexString(), c.name])),
      candidateParties: Object.fromEntries(ids.map((id) => [id, "independent"])),
      turnSnapshots: [],
      rankedBallots: [
        { preferences: ids, weight: 40 },
        { preferences: [ids[1], ids[0], ids[2]], weight: 35 },
        { preferences: [ids[2], ids[1], ids[0]], weight: 25 },
      ],
    },
  ]);
  return {
    db,
    now,
    incumbent,
    election,
    candidates,
    assumption: Math.ceil(terenaCivilDateTurn("2029-01-20", 2028)),
  };
}

describe("native Terena presidential certification and assumption", () => {
  it("counts native rankings and keeps the incumbent until the canonical assumption", async () => {
    const f = fixture();
    expect(await processTerenaPresidentialTransition(f.db, f.now, 38)).toEqual({
      certified: 0,
      assumed: 0,
    });
    expect(await processTerenaPresidentialTransition(f.db, f.now, 39)).toEqual({
      certified: 1,
      assumed: 0,
    });
    const certified = await f.db.collection("elections").findOne({ _id: f.election._id });
    expect(certified?.terenaPresidentialMandate.certification.winnerCandidateId).toBe(
      f.candidates[1]._id.toHexString()
    );
    expect(
      (await f.db.collection("electedOfficials").findOne({ officeType: "president" }))?.nppId
    ).toEqual(f.incumbent);
    expect(await processTerenaPresidentialTransition(f.db, f.now, f.assumption - 1)).toEqual({
      certified: 0,
      assumed: 0,
    });
    expect(await processTerenaPresidentialTransition(f.db, f.now, f.assumption)).toEqual({
      certified: 0,
      assumed: 1,
    });
    expect(
      await f.db.collection("electedOfficials").findOne({ officeType: "president" })
    ).toMatchObject({
      nppId: f.candidates[1].nppId,
      electionId: f.election._id,
      termEnds: new Date("2034-01-20T00:00:00Z"),
    });
    expect(
      (await f.db.collection("npps").findOne({ _id: f.candidates[1].nppId }))?.executiveTermsServed
        .TER
    ).toBe(1);
    expect(await processTerenaPresidentialTransition(f.db, f.now, f.assumption)).toEqual({
      certified: 0,
      assumed: 0,
    });
    expect(
      (await f.db.collection("npps").findOne({ _id: f.candidates[1].nppId }))?.executiveTermsServed
        .TER
    ).toBe(1);
    expect(
      await f.db.collection("electedOfficials").countDocuments({ officeType: "vicePresident" })
    ).toBe(0);
  });
  it("rolls native office and counted-term writes back with assumption custody", async () => {
    const f = fixture();
    await processTerenaPresidentialTransition(f.db, f.now, 39);
    await expect(
      withSessionDb(f.db, async (tx) => {
        await processTerenaPresidentialTransition(tx, f.now, f.assumption);
        throw new Error("deliberate assumption rollback");
      })
    ).rejects.toThrow("deliberate assumption rollback");
    expect(
      (await f.db.collection("electedOfficials").findOne({ officeType: "president" }))?.nppId
    ).toEqual(f.incumbent);
    expect(
      (await f.db.collection("npps").findOne({ _id: f.candidates[1].nppId }))?.executiveTermsServed
        .TER
    ).toBe(0);
    expect((await f.db.collection("elections").findOne({ _id: f.election._id }))?.status).toBe(
      "completed"
    );
  });
  it("rejects changed frozen ballots instead of transferring authority", async () => {
    const f = fixture();
    await processTerenaPresidentialTransition(f.db, f.now, 39);
    await f.db
      .collection("electionVoteTallies")
      .updateOne(
        { electionId: f.election._id },
        { $set: { "rankedBallots.0.weight": 41, [`totalVotes.${f.candidates[0]._id}`]: 41 } }
      );
    await expect(processTerenaPresidentialTransition(f.db, f.now, f.assumption)).rejects.toThrow(
      "frozen native count"
    );
    expect(
      (await f.db.collection("electedOfficials").findOne({ officeType: "president" }))?.nppId
    ).toEqual(f.incumbent);
  });
  it("never routes Terena presidential rows through the upstream immediate resolver", async () => {
    const f = fixture();
    expect(await resolveOneGeneralElection(f.db, f.election, null, 39, f.now)).toEqual({
      resolved: false,
      newsOutcomes: [],
    });
    expect(
      await resolveOneGeneralElection(
        f.db,
        { ...f.election, electionType: "special_president" },
        null,
        39,
        f.now
      )
    ).toEqual({ resolved: false, newsOutcomes: [] });
    await f.db
      .collection("elections")
      .updateOne({ _id: f.election._id }, { $set: { electionType: "special_president" } });
    await expect(processTerenaPresidentialTransition(f.db, f.now, 39)).rejects.toThrow(
      "succession and remainder-term host"
    );
    await f.db
      .collection("elections")
      .updateOne({ _id: f.election._id }, { $set: { electionType: "president" } });
    await f.db
      .collection("elections")
      .updateOne({ _id: f.election._id }, { $unset: { terenaPresidentialMandate: "" } });
    await expect(processTerenaPresidentialTransition(f.db, f.now, 39)).rejects.toThrow("mandate");
  });
  it("catches an overdue certification and assumption atomically in one native observation", async () => {
    const f = fixture();
    expect(await processTerenaPresidentialTransition(f.db, f.now, f.assumption)).toEqual({
      certified: 1,
      assumed: 1,
    });
    expect(
      (await f.db.collection("npps").findOne({ _id: f.candidates[1].nppId }))?.executiveTermsServed
        .TER
    ).toBe(1);
  });
  it("preserves the native two-elected-term limit in the ranked candidate field", async () => {
    const f = fixture();
    await f.db
      .collection("npps")
      .updateOne({ _id: f.candidates[0].nppId }, { $set: { "executiveTermsServed.TER": 2 } });
    await processTerenaPresidentialTransition(f.db, f.now, 39);
    const tally = await f.db
      .collection("electionVoteTallies")
      .findOne({ electionId: f.election._id });
    expect(tally?.prStvResult.seats).not.toHaveProperty(f.candidates[0]._id.toHexString());
    expect(tally?.totalVotes[f.candidates[0]._id.toHexString()]).toBe(40);
  });
  it("retains other ministers and vacates only the President-elect's own Cabinet position", async () => {
    const f = fixture();
    await f.db.collection("cabinetMembers").insertMany([
      {
        _id: new ObjectId(),
        countryId: "TER",
        positionId: "minister_of_finance",
        nppId: f.candidates[1].nppId,
        characterId: null,
        isNPP: true,
      },
      {
        _id: new ObjectId(),
        countryId: "TER",
        positionId: "minister_of_health",
        nppId: f.candidates[0].nppId,
        characterId: null,
        isNPP: true,
      },
    ]);
    await processTerenaPresidentialTransition(f.db, f.now, 39);
    expect(await f.db.collection("cabinetMembers").countDocuments()).toBe(2);
    await processTerenaPresidentialTransition(f.db, f.now, f.assumption);
    expect(await f.db.collection("cabinetMembers").countDocuments()).toBe(1);
    expect(
      (await f.db.collection("cabinetMembers").findOne({ countryId: "TER" }))?.positionId
    ).toBe("minister_of_health");
  });
  it("does not certify anything when the certification transaction rolls back", async () => {
    const f = fixture();
    await expect(
      withSessionDb(f.db, async (tx) => {
        await processTerenaPresidentialTransition(tx, f.now, 39);
        throw new Error("deliberate certification rollback");
      })
    ).rejects.toThrow("deliberate certification rollback");
    expect(
      (await f.db.collection("elections").findOne({ _id: f.election._id }))
        ?.terenaPresidentialMandate
    ).not.toHaveProperty("certification");
    expect(
      (await f.db.collection("electionVoteTallies").findOne({ electionId: f.election._id }))
        ?.finalized
    ).toBe(false);
  });
});
