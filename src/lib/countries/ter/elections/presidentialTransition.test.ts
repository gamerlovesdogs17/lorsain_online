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
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { restoreTerenaActingDuties, hasSuspendedTerenaDuties } from "../actingDuties";
import { seatedTerenaSpeaker } from "../legislature/scheduling";
import { buildScopedVoteInputs } from "@/lib/congress/billVoting";
import { seatPresidentialExecutive } from "@/lib/elections/resolution/presidentExecutiveSeating";
import { authorizeTerenaNominationContest } from "./nominationAuthorization";
import { registerTerenaCivicSupporter } from "./nominationSupporter";
import {
  castTerenaNominationBallot,
  certifyTerenaNomination,
  freezeTerenaNominationRoll,
} from "./nominationRolls";
import { terenaOpeningPresidentialFacts } from "../rules/presidentialEligibility";
import canonicalParties from "../data/terena_parties.json";
import type { ElectionCandidate } from "@/lib/db/types/election";

vi.mock("@/lib/analytics/officeTransitionAnalytics", () => ({
  captureOfficeTransition: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/notifications", () => ({
  createNotifications: vi.fn(),
  createNotification: vi.fn(),
}));

function fixture() {
  const { db, memory } = createTransactionalMemoryDb();
  Object.assign(db, { databaseName: "lorsain-2-dev-terena-processing-constitutional-unit" });
  Object.assign(db.client, { options: { hosts: [{ host: "127.0.0.1" }] } });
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
      terenaPresidentialFacts: {
        source: "explicit-constitutional-fixture",
        birthDate: "1980-01-01",
        citizenship: "TER",
        residenceYearsLowerBound: 10,
        attestedAsOf: "2028-01-01",
        nationalOfficeDisqualifications: [],
      },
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
  it.each(["speaker", "minister"] as const)(
    "suspends and restores retained %s duties without erasing the Assembly mandate",
    async (role) => {
      const f = await continuityFixture();
      const id = f.candidates[1].nppId;
      const mandate = {
        _id: new ObjectId(),
        countryId: "TER" as const,
        officeType: "terAssembly" as const,
        nppId: id,
        isNPP: true,
        characterId: null,
        seatsHeld: 1,
        createdAt: f.now,
        updatedAt: f.now,
      };
      await electedOfficialsCollection(f.db).insertOne(mandate);
      if (role === "speaker")
        await electedOfficialsCollection(f.db).insertOne({
          ...mandate,
          _id: new ObjectId(),
          officeType: "speaker",
        });
      else
        await f.db.collection("cabinetMembers").insertOne({
          _id: new ObjectId(),
          countryId: "TER",
          positionId: "minister_of_justice",
          characterId: null,
          nppId: id,
        });
      const priorOffice = { type: role === "speaker" ? "speaker" : "terCabinet" };
      await nppsCollection(f.db).updateOne({ _id: id }, { $set: { currentOffice: priorOffice } });
      await expect(
        withSessionDb(f.db, async (tx) => {
          await resignNppExecutiveOffice(tx, f.office, f.incumbentPerson, f.now);
          throw new Error("retained-duty rollback");
        })
      ).rejects.toThrow("retained-duty rollback");
      expect(
        (await electedOfficialsCollection(f.db).findOne({ _id: mandate._id }))?.terenaDutySuspension
      ).toBeUndefined();
      expect((await nppsCollection(f.db).findOne({ _id: id }))?.currentOffice).toEqual(priorOffice);
      const attempts = await Promise.allSettled([
        resignNppExecutiveOffice(f.db, f.office, f.incumbentPerson, f.now),
        resignNppExecutiveOffice(f.db, f.office, f.incumbentPerson, f.now),
      ]);
      expect(attempts.filter((row) => row.status === "fulfilled")).toHaveLength(1);
      const retained = (await electedOfficialsCollection(f.db).findOne({ _id: mandate._id }))!;
      expect(retained.nppId).toEqual(id);
      expect(hasSuspendedTerenaDuties(retained)).toBe(true);
      expect(
        buildScopedVoteInputs({ [`npp_${id}`]: "for" }, [retained], {
          countryId: "TER",
          officeType: "terAssembly",
        }).votes
      ).toEqual({});
      if (role === "speaker") expect(await seatedTerenaSpeaker(f.db, "npp")).toBeNull();
      else
        expect(
          hasSuspendedTerenaDuties((await cabinetMembersCollection(f.db).findOne({ nppId: id }))!)
        ).toBe(true);
      expect((await nppsCollection(f.db).findOne({ _id: id }))?.executiveTermsServed?.TER).toBe(0);
      const replacement = (await f.db
        .collection<ElectionCandidate>("electionCandidates")
        .findOne({ _id: f.candidates[0]._id }))!;
      const replace = (tx: typeof f.db) =>
        seatPresidentialExecutive(tx, {
          election: { ...f.election, _id: new ObjectId(), cycle: 2 },
          winnerCandidate: replacement,
          now: f.now,
          preserveCabinet: true,
        });
      await expect(
        withSessionDb(f.db, async (tx) => {
          await restoreTerenaActingDuties(tx, f.now);
          await replace(tx);
          throw new Error("restoration rollback");
        })
      ).rejects.toThrow("restoration rollback");
      expect(
        hasSuspendedTerenaDuties(
          (await electedOfficialsCollection(f.db).findOne({ _id: mandate._id }))!
        )
      ).toBe(true);
      await withSessionDb(f.db, async (tx) => {
        await restoreTerenaActingDuties(tx, f.now);
        await replace(tx);
      });
      expect(
        hasSuspendedTerenaDuties(
          (await electedOfficialsCollection(f.db).findOne({ _id: mandate._id }))!
        )
      ).toBe(false);
      expect((await nppsCollection(f.db).findOne({ _id: id }))?.currentOffice).toEqual(priorOffice);
      if (role === "speaker") expect((await seatedTerenaSpeaker(f.db, "npp"))?.id).toEqual(id);
      else
        expect(
          (await f.db.collection("cabinetMembers").findOne({ nppId: id }))?.terenaDutySuspension
        ).toBeUndefined();
      expect(await withSessionDb(f.db, (tx) => restoreTerenaActingDuties(tx, f.now))).toBe(0);
    }
  );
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
    await f.db.collection("characters").insertOne({
      _id: winner.nppId,
      countryId: "TER",
      name: winner.name,
      terenaPresidentialFacts: (await nppsCollection(f.db).findOne({ _id: winner.nppId }))!
        .terenaPresidentialFacts,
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
  it("does not vacate a presidency without an available constitutional successor", async () => {
    const f = fixture();
    await f.db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 29 } });
    await expect(
      resignNppExecutiveOffice(
        f.db,
        (await electedOfficialsCollection(f.db).findOne({ officeType: "president" }))!,
        (await nppsCollection(f.db).findOne({ _id: f.incumbent }))!,
        f.now
      )
    ).rejects.toThrow("no available constitutional successor");
    expect(
      (await electedOfficialsCollection(f.db).findOne({ officeType: "president" }))?.nppId
    ).toEqual(f.incumbent);
  });
  it.each(["speaker", "justice", "finance", "foreign"] as const)(
    "uses the available %s for general acting continuity without fabricating a ballot",
    async (role) => {
      const f = fixture();
      await f.db
        .collection("gameState")
        .updateOne({ _id: "current" as never }, { $set: { currentTurn: 29 } });
      const id = f.candidates[0].nppId;
      const held = {
        _id: new ObjectId(),
        countryId: "TER" as const,
        nppId: id,
        characterId: null,
        isNPP: true,
        createdAt: f.now,
        updatedAt: f.now,
      };
      const priorOffice =
        role === "speaker"
          ? { type: "speaker" }
          : {
              type: "parliamentaryCabinet",
              positionId: `minister_of_${role === "foreign" ? "foreign_affairs" : role}`,
            };
      await nppsCollection(f.db).updateOne({ _id: id }, { $set: { currentOffice: priorOffice } });
      if (role === "speaker") {
        await electedOfficialsCollection(f.db).insertMany([
          { ...held, officeType: "speaker" },
          { ...held, _id: new ObjectId(), officeType: "terAssembly", seatsHeld: 1 },
        ]);
      } else {
        await f.db
          .collection("cabinetMembers")
          .insertOne({ ...held, positionId: priorOffice.positionId });
      }
      const office = (await electedOfficialsCollection(f.db).findOne({ officeType: "president" }))!;
      const incumbent = (await nppsCollection(f.db).findOne({ _id: f.incumbent }))!;
      const electionsBefore = await f.db.collection("elections").find({}).toArray();
      const candidatesBefore = await f.db.collection("electionCandidates").find({}).toArray();
      await expect(
        withSessionDb(f.db, async (tx) => {
          await resignNppExecutiveOffice(tx, office, incumbent, f.now);
          throw new Error("general rollback");
        })
      ).rejects.toThrow("general rollback");
      expect((await nppsCollection(f.db).findOne({ _id: id }))?.currentOffice).toEqual(priorOffice);
      const attempts = await Promise.allSettled([
        resignNppExecutiveOffice(f.db, office, incumbent, f.now),
        resignNppExecutiveOffice(f.db, office, incumbent, f.now),
      ]);
      expect(attempts.filter((row) => row.status === "fulfilled")).toHaveLength(1);
      expect(await electedOfficialsCollection(f.db).findOne({ _id: office._id })).toMatchObject({
        nppId: id,
        isActing: true,
        termEnds: office.termEnds,
      });
      expect((await nppsCollection(f.db).findOne({ _id: id }))?.executiveTermsServed?.TER).toBe(0);
      expect(await f.db.collection("elections").find({}).toArray()).toEqual(electionsBefore);
      expect(await f.db.collection("electionCandidates").find({}).toArray()).toEqual(
        candidatesBefore
      );
      const retained =
        role === "speaker"
          ? await electedOfficialsCollection(f.db).findOne({ _id: held._id })
          : await cabinetMembersCollection(f.db).findOne({ _id: held._id });
      expect(hasSuspendedTerenaDuties(retained!)).toBe(true);
    }
  );
  it("replaces resigning general acting holders without cycling or restarting the vacancy", async () => {
    const f = fixture();
    await f.db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 29 } });
    const [speaker, justice, finance] = f.candidates.map((candidate) => candidate.nppId);
    const speakerRow = {
      _id: new ObjectId(),
      countryId: "TER" as const,
      officeType: "speaker",
      nppId: speaker,
      characterId: null,
      isNPP: true,
      createdAt: f.now,
      updatedAt: f.now,
    };
    await electedOfficialsCollection(f.db).insertMany([
      speakerRow,
      { ...speakerRow, _id: new ObjectId(), officeType: "terAssembly", seatsHeld: 1 },
    ]);
    await cabinetMembersCollection(f.db).insertMany([
      {
        ...speakerRow,
        _id: new ObjectId(),
        nppId: justice,
        positionId: "minister_of_justice",
        characterName: "Justice",
        appointedByPresidentId: f.incumbent,
        appointedByCharacterId: null,
        appointedAt: f.now,
        confirmedAt: f.now,
      },
      {
        ...speakerRow,
        _id: new ObjectId(),
        nppId: finance,
        positionId: "minister_of_finance",
        characterName: "Finance",
        appointedByPresidentId: f.incumbent,
        appointedByCharacterId: null,
        appointedAt: f.now,
        confirmedAt: f.now,
      },
    ]);
    await nppsCollection(f.db).updateOne(
      { _id: speaker },
      { $set: { currentOffice: { type: "terAssembly" } } }
    );
    for (const id of [justice, finance])
      await nppsCollection(f.db).updateOne(
        { _id: id },
        { $set: { currentOffice: { type: "terCabinet" } } }
      );
    const president = () => electedOfficialsCollection(f.db).findOne({ officeType: "president" });
    const resign = async () => {
      const office = (await president())!;
      const person = (await nppsCollection(f.db).findOne({ _id: office.nppId! }))!;
      await resignNppExecutiveOffice(f.db, office, person, f.now);
    };
    await resign();
    const first = (await president())!;
    expect(first.nppId).toEqual(speaker);
    await f.db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 30 } });
    await expect(
      withSessionDb(f.db, async (tx) => {
        await resignNppExecutiveOffice(
          tx,
          first,
          (await nppsCollection(tx).findOne({ _id: speaker }))!,
          f.now
        );
        throw new Error("replacement rollback");
      })
    ).rejects.toThrow("replacement rollback");
    expect((await president())?.nppId).toEqual(speaker);
    expect(
      hasSuspendedTerenaDuties(
        (await electedOfficialsCollection(f.db).findOne({ _id: speakerRow._id }))!
      )
    ).toBe(true);
    const actingSpeaker = (await nppsCollection(f.db).findOne({ _id: speaker }))!;
    const attempts = await Promise.allSettled([
      resignNppExecutiveOffice(f.db, first, actingSpeaker, f.now),
      resignNppExecutiveOffice(f.db, first, actingSpeaker, f.now),
    ]);
    expect(attempts.filter((row) => row.status === "fulfilled")).toHaveLength(1);
    expect((await president())?.nppId).toEqual(justice);
    expect((await nppsCollection(f.db).findOne({ _id: speaker }))?.currentOffice).toEqual({
      type: "terAssembly",
    });
    expect(
      hasSuspendedTerenaDuties(
        (await electedOfficialsCollection(f.db).findOne({ _id: speakerRow._id }))!
      )
    ).toBe(false);
    await resign();
    const last = (await president())!;
    expect(last.nppId).toEqual(finance);
    expect(last.terenaPresidentialVacancy?.origin).toEqual({
      receiptId: first.terenaPresidentialVacancy!.receiptId,
      civilDate: "2028-08-01",
      turn: 29,
    });
    expect(last.terenaPresidentialVacancy?.unavailableHolders).toHaveLength(3);
    expect(last.termEnds).toEqual(first.termEnds);
    await expect(resign()).rejects.toThrow("no available constitutional successor");
    expect((await president())?.nppId).toEqual(finance);
    expect(await f.db.collection("elections").countDocuments()).toBe(1);
    expect(await f.db.collection("electionCandidates").countDocuments()).toBe(3);
    for (const id of [speaker, justice, finance])
      expect((await nppsCollection(f.db).findOne({ _id: id }))?.executiveTermsServed?.TER).toBe(0);
  });

  it("refuses an early vacancy when no acting successor exists and rolls the special contest back", async () => {
    const f = fixture();
    await f.db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 1 } });
    const office = (await electedOfficialsCollection(f.db).findOne({ officeType: "president" }))!;
    const before = await f.db.collection("elections").countDocuments();
    await expect(
      resignNppExecutiveOffice(
        f.db,
        office,
        (await nppsCollection(f.db).findOne({ _id: f.incumbent }))!,
        f.now
      )
    ).rejects.toThrow("no available constitutional successor");
    expect((await electedOfficialsCollection(f.db).findOne({ _id: office._id }))?.nppId).toEqual(
      f.incumbent
    );
    expect(await f.db.collection("elections").countDocuments()).toBe(before);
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
  it("refuses party certification without its canonical nomination lifecycle", async () => {
    const f = fixture();
    await f.db
      .collection("politicalParties")
      .insertOne({ _id: new ObjectId(), countryId: "TER", sequentialId: 1, name: "Labour Party" });
    await f.db
      .collection("electionCandidates")
      .updateOne({ _id: f.candidates[0]._id }, { $set: { party: "1" } });
    await nppsCollection(f.db).updateOne({ _id: f.candidates[0].nppId }, { $set: { party: "1" } });
    await expect(processTerenaPresidentialTransition(f.db, f.now, 39)).rejects.toThrow(
      "native weighted_ranked_choice nomination authorization and certification"
    );
    expect(
      (await electedOfficialsCollection(f.db).findOne({ officeType: "president" }))?.nppId
    ).toEqual(f.incumbent);
    expect(
      (await f.db.collection("elections").findOne({ _id: f.election._id }))
        ?.terenaPresidentialMandate
    ).not.toHaveProperty("certification");
  });

  it("keeps certification closed after actual contest authorization until nomination ballots exist", async () => {
    const f = fixture(),
      partyId = new ObjectId();
    await f.db.collection("politicalParties").insertOne({
      _id: partyId,
      countryId: "TER",
      sequentialId: 1,
      name: "Labour Party",
      chairId: null,
      chairNppId: f.candidates[0].nppId,
    });
    await nppsCollection(f.db).updateOne({ _id: f.candidates[0].nppId }, { $set: { party: "1" } });
    await f.db
      .collection("electionCandidates")
      .updateOne({ _id: f.candidates[0]._id }, { $set: { party: "1" } });
    await f.db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 29 } });
    await f.db
      .collection("elections")
      .updateOne({ _id: f.election._id }, { $set: { status: "upcoming" } });
    expect(
      (
        await authorizeTerenaNominationContest(
          f.db,
          {
            electionId: f.election._id,
            partyId,
            receiptId: new ObjectId(),
            actor: { kind: "npp", id: f.candidates[0].nppId },
          },
          f.now
        )
      ).applied
    ).toBe(true);
    await f.db
      .collection("elections")
      .updateOne({ _id: f.election._id }, { $set: { status: "completed" } });
    await expect(processTerenaPresidentialTransition(f.db, f.now, 39)).rejects.toThrow(
      "actual delegate appointment, nomination ballots and certification"
    );
    expect(
      (await electedOfficialsCollection(f.db).findOne({ officeType: "president" }))?.nppId
    ).toEqual(f.incumbent);
    expect(
      (await f.db.collection("elections").findOne({ _id: f.election._id }))
        ?.terenaPresidentialMandate
    ).not.toHaveProperty("certification");
  });

  it("consumes only the certified party nominee on the native general ballot", async () => {
    const f = fixture(),
      partyId = new ObjectId();
    const party = canonicalParties.parties.find((row) => row.id === "PARTY_CR")!;
    await f.db.collection("politicalParties").insertOne({
      _id: partyId,
      countryId: "TER",
      sequentialId: 1,
      name: party.name,
      chairId: null,
      chairNppId: f.candidates[0].nppId,
    });
    await nppsCollection(f.db).updateMany(
      { _id: { $in: [f.candidates[0].nppId, f.candidates[1].nppId] } },
      { $set: { party: "1", homeState: "FDV" } }
    );
    await nppsCollection(f.db).updateOne(
      { _id: f.candidates[2].nppId },
      { $set: { homeState: "P01" } }
    );
    await nppsCollection(f.db).updateOne(
      { _id: f.candidates[0].nppId },
      {
        $set: {
          terenaPresidentialFacts: terenaOpeningPresidentialFacts({
            id: "NPC003",
            birth_date: "1980-04-07",
          }),
        },
      }
    );
    await f.db
      .collection("electionCandidates")
      .updateMany(
        { _id: { $in: [f.candidates[0]._id, f.candidates[1]._id] } },
        { $set: { party: "1" } }
      );
    await f.db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 29 } });
    await f.db
      .collection("elections")
      .updateOne({ _id: f.election._id }, { $set: { status: "upcoming", primaryEndTurn: 35 } });
    const authorized = await authorizeTerenaNominationContest(
      f.db,
      {
        electionId: f.election._id,
        partyId,
        actor: { kind: "npp", id: f.candidates[0].nppId },
        receiptId: new ObjectId(),
      },
      f.now
    );
    await f.db.collection("electionCandidates").updateOne(
      { _id: f.candidates[0]._id },
      {
        $set: {
          countryId: "TER",
          terenaNomination: {
            stage: "application",
            policy: "TER-DEV-NOMINATION-1",
            canonicalPartyId: "PARTY_CR",
            authorityReceiptId: authorized.authorization.receiptId,
            filedTurn: 29,
            factsSource: "explicit-constitutional-fixture",
            pollDate: "2028-10-14",
            ageOnPollDay: 48,
          },
        },
      }
    );
    await registerTerenaCivicSupporter({
      db: f.db,
      candidateId: f.candidates[0]._id,
      actor: { kind: "npp", id: f.candidates[2].nppId },
      receiptId: new ObjectId(),
      now: f.now,
    });
    await f.db
      .collection("gameState")
      .updateOne({ _id: "current" as never }, { $set: { currentTurn: 35 } });
    const contest = { db: f.db, electionId: f.election._id, partyId, now: f.now };
    await freezeTerenaNominationRoll({ ...contest, receiptId: new ObjectId() });
    await castTerenaNominationBallot({
      ...contest,
      actor: { kind: "npp", id: f.candidates[2].nppId },
      receiptId: new ObjectId(),
      preferences: [`npp:${f.candidates[0].nppId}`],
    });
    const certified = await certifyTerenaNomination({ ...contest, receiptId: new ObjectId() });
    expect(certified.certification.nomineeCandidateId).toBe(f.candidates[0]._id.toHexString());
    await f.db
      .collection("elections")
      .updateOne({ _id: f.election._id }, { $set: { status: "completed" } });
    expect(await processTerenaPresidentialTransition(f.db, f.now, 39)).toEqual({
      certified: 1,
      assumed: 0,
    });
    expect(
      (await f.db.collection("elections").findOne({ _id: f.election._id }))
        ?.terenaPresidentialMandate.certification.winnerCandidateId
    ).toBe(f.candidates[0]._id.toHexString());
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
      "inconsistent native scope"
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
  it("refuses certification with missing or underage public-law facts without rewriting votes", async () => {
    const f = fixture();
    await f.db
      .collection("npps")
      .updateOne({ _id: f.candidates[0].nppId }, { $unset: { terenaPresidentialFacts: "" } });
    await expect(processTerenaPresidentialTransition(f.db, f.now, 39)).rejects.toThrow(
      "individual presidential eligibility facts are missing"
    );
    expect(
      (await f.db.collection("electionVoteTallies").findOne({ electionId: f.election._id }))
        ?.finalized
    ).toBe(false);
    await f.db.collection("npps").updateOne(
      { _id: f.candidates[0].nppId },
      {
        $set: {
          terenaPresidentialFacts: {
            source: "explicit-fixture-correction",
            birthDate: "1993-10-15",
            citizenship: "TER",
            residenceYearsLowerBound: 10,
            attestedAsOf: "2028-01-01",
            nationalOfficeDisqualifications: [],
          },
        },
      }
    );
    await expect(processTerenaPresidentialTransition(f.db, f.now, 39)).rejects.toThrow(
      "minimum age on election day"
    );
    const tally = await f.db
      .collection("electionVoteTallies")
      .findOne({ electionId: f.election._id });
    expect(tally?.totalVotes[f.candidates[0]._id.toHexString()]).toBe(40);
    expect(
      (await electedOfficialsCollection(f.db).findOne({ officeType: "president" }))?.nppId
    ).toEqual(f.incumbent);
  });
  it("replays a legitimate second elected term without treating its counted win as a third candidacy", async () => {
    const f = fixture();
    await f.db
      .collection("npps")
      .updateOne({ _id: f.candidates[1].nppId }, { $set: { "executiveTermsServed.TER": 1 } });
    await processTerenaPresidentialTransition(f.db, f.now, 39);
    expect(await processTerenaPresidentialTransition(f.db, f.now, f.assumption)).toMatchObject({
      assumed: 1,
    });
    expect(
      (await nppsCollection(f.db).findOne({ _id: f.candidates[1].nppId }))?.executiveTermsServed
        ?.TER
    ).toBe(2);
    expect(await processTerenaPresidentialTransition(f.db, f.now, f.assumption)).toEqual({
      certified: 0,
      assumed: 0,
    });
    expect(
      (await nppsCollection(f.db).findOne({ _id: f.candidates[1].nppId }))?.executiveTermsServed
        ?.TER
    ).toBe(2);
  });
  it("does not reopen certified losers' public-law evidence when seating the verified winner", async () => {
    const f = fixture();
    await processTerenaPresidentialTransition(f.db, f.now, 39);
    await f.db
      .collection("npps")
      .updateOne({ _id: f.candidates[0].nppId }, { $unset: { terenaPresidentialFacts: "" } });
    expect(await processTerenaPresidentialTransition(f.db, f.now, f.assumption)).toMatchObject({
      assumed: 1,
    });
    expect(
      (await electedOfficialsCollection(f.db).findOne({ officeType: "president" }))?.nppId
    ).toEqual(f.candidates[1].nppId);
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
