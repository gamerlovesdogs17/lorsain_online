import { describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { buildTerenaPresidentialMandate, terenaCivilDateTurn } from "../rules/presidentialElection";
import { processTerenaPresidentialTransition } from "./presidentialTransition";
import { resolveOneGeneralElection } from "@/lib/elections/resolution/generalResolution";
import type { Election } from "@/lib/db/types/election";
import { resignNppExecutiveOffice } from "@/lib/elections/resignExecutiveOffice";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";

vi.mock("@/lib/analytics/officeTransitionAnalytics", () => ({
  captureOfficeTransition: vi.fn().mockResolvedValue(undefined),
}));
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
  async function continuityFixture() {
    const f = fixture();
    await f.db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 49 } });
    await processTerenaPresidentialTransition(f.db, f.now, 49);
    const office = (await electedOfficialsCollection(f.db).findOne({ officeType: "president" }))!;
    const incumbent = (await nppsCollection(f.db).findOne({ _id: f.incumbent }))!;
    return { ...f, office, incumbentPerson: incumbent };
  }
  it("seats the certified President-elect as acting immediately and counts only the regular term", async () => {
    const f = await continuityFixture();
    const cabinet = {
      _id: new ObjectId(),
      countryId: "TER",
      nppId: f.candidates[0].nppId,
      ministry: "finance",
    };
    await f.db.collection("cabinetMembers").insertOne(cabinet);
    await resignNppExecutiveOffice(f.db, f.office, f.incumbentPerson, f.now);
    expect(await electedOfficialsCollection(f.db).findOne({ _id: f.office._id })).toMatchObject({
      nppId: f.candidates[1].nppId,
      isActing: true,
      termEnds: f.office.termEnds,
    });
    expect(
      (await nppsCollection(f.db).findOne({ _id: f.candidates[1].nppId }))?.executiveTermsServed
        ?.TER
    ).toBe(0);
    expect(await f.db.collection("cabinetMembers").findOne({ _id: cabinet._id })).toEqual(cabinet);
    expect(await processTerenaPresidentialTransition(f.db, f.now, 49)).toEqual({
      certified: 0,
      assumed: 0,
    });
    await expect(
      resignNppExecutiveOffice(f.db, f.office, f.incumbentPerson, f.now)
    ).rejects.toThrow("Office holder changed");
    await processTerenaPresidentialTransition(f.db, f.now, f.assumption);
    expect(await electedOfficialsCollection(f.db).findOne({ _id: f.office._id })).toMatchObject({
      isActing: false,
      termEnds: new Date("2034-01-20T00:00:00Z"),
    });
    expect(
      (await nppsCollection(f.db).findOne({ _id: f.candidates[1].nppId }))?.executiveTermsServed
        ?.TER
    ).toBe(1);
    expect(await processTerenaPresidentialTransition(f.db, f.now, f.assumption)).toEqual({
      certified: 0,
      assumed: 0,
    });
  });
  it("rolls resignation, vacancy custody and acting seating back together", async () => {
    const f = await continuityFixture();
    await expect(
      withSessionDb(f.db, async (tx) => {
        await resignNppExecutiveOffice(tx, f.office, f.incumbentPerson, f.now);
        throw new Error("continuity rollback");
      })
    ).rejects.toThrow("continuity rollback");
    expect(await electedOfficialsCollection(f.db).findOne({ _id: f.office._id })).toMatchObject({
      nppId: f.incumbent,
    });
    expect((await nppsCollection(f.db).findOne({ _id: f.incumbent }))?.currentOffice?.type).toBe(
      "president"
    );
    expect(
      (await f.db.collection("elections").findOne({ _id: f.election._id }))
        ?.terenaPresidentialMandate.actingAppointment
    ).toBeUndefined();
  });
  it("keeps a player's acting career separate from the elected term", async () => {
    const f = fixture();
    const winner = f.candidates[1];
    await f.db.collection("electionCandidates").updateOne(
      { _id: winner._id },
      {
        $set: { isNPP: false, characterId: winner.nppId },
        $unset: { nppId: "" },
      }
    );
    await f.db
      .collection("characters")
      .insertOne({
        _id: winner.nppId,
        countryId: "TER",
        name: winner.name,
        party: "independent",
        currentOffice: null,
        careerHistory: [],
      });
    await f.db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 49 } });
    await processTerenaPresidentialTransition(f.db, f.now, 49);
    await resignNppExecutiveOffice(
      f.db,
      (await electedOfficialsCollection(f.db).findOne({ officeType: "president" }))!,
      (await nppsCollection(f.db).findOne({ _id: f.incumbent }))!,
      f.now
    );
    const acting = await f.db.collection("characters").findOne({ _id: winner.nppId });
    expect(acting?.careerHistory).toHaveLength(1);
    expect(acting?.careerHistory[0]).toMatchObject({ type: "appointed", isActing: true });
    expect(acting?.executiveTermsServed?.TER).toBeUndefined();
    await processTerenaPresidentialTransition(f.db, f.now, f.assumption);
    const elected = await f.db.collection("characters").findOne({ _id: winner.nppId });
    expect(elected?.careerHistory).toHaveLength(2);
    expect(elected?.executiveTermsServed.TER).toBe(1);
  });
  it("does not vacate a presidency without a certified continuity mandate", async () => {
    const f = fixture();
    await expect(
      resignNppExecutiveOffice(
        f.db,
        (await electedOfficialsCollection(f.db).findOne({ officeType: "president" }))!,
        (await nppsCollection(f.db).findOne({ _id: f.incumbent }))!,
        f.now
      )
    ).rejects.toThrow("general succession host");
    expect(
      (await electedOfficialsCollection(f.db).findOne({ officeType: "president" }))?.nppId
    ).toEqual(f.incumbent);
  });
  it("rejects incompatible duties and preserves the incumbent instead of vacating early", async () => {
    const f = await continuityFixture();
    await nppsCollection(f.db).updateOne(
      { _id: f.candidates[1].nppId },
      { $set: { currentOffice: { type: "house" } } }
    );
    await expect(
      resignNppExecutiveOffice(f.db, f.office, f.incumbentPerson, f.now)
    ).rejects.toThrow("incompatible-office suspension");
    expect((await electedOfficialsCollection(f.db).findOne({ _id: f.office._id }))?.nppId).toEqual(
      f.incumbent
    );
  });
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
