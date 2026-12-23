import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import geography from "../data/terena_geography.json";
import {
  closeTerenaCompletedAssemblyCandidacies,
  fileTerenaAssemblyNpcCandidates,
} from "./assemblyFiling";

describe("Terena Assembly NPC filing", () => {
  it("does not file sitting Assembly members in a by-election", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    const district = geography.constituencies.find((row) => row.id === "C002")!;
    const electionId = new ObjectId();
    const election = {
      _id: electionId,
      countryId: "TER",
      electionType: "special_terAssembly",
      state: "C002",
      status: "active",
      startTurn: 1,
      primaryEndTurn: 10,
      totalSeats: 1,
    };
    memory.seed("elections", [election]);
    const sitting = new ObjectId();
    const residents = ["1", "2", "3", "1"].map((party, index) => ({
      _id: new ObjectId(),
      countryId: "TER",
      name: `Eligible resident ${index + 1}`,
      party,
      homeState: district.plurality_province_id,
      retiredAt: null,
    }));
    memory.seed("npps", [
      {
        _id: sitting,
        countryId: "TER",
        name: "Sitting member elsewhere",
        party: "1",
        homeState: district.plurality_province_id,
        retiredAt: null,
      },
      ...residents,
    ]);
    memory.seed("electedOfficials", [
      {
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "terAssembly",
        nppId: sitting,
        constituencyId: "C048",
        seatsHeld: 1,
      },
    ]);
    const filed = await fileTerenaAssemblyNpcCandidates(db, {
      now: new Date("2028-01-01T00:00:00Z"),
      currentTurn: 2,
      elections: [election],
    });
    expect(filed).toBe(2);
    const candidates = await db.collection("electionCandidates").find({ electionId }).toArray();
    expect(candidates).toHaveLength(2);
    expect(candidates.some((row) => row.nppId?.equals(sitting))).toBe(false);
    expect(new Set(candidates.map((row) => row.party)).size).toBe(2);
  });

  it("closes stale candidacies on certified races and does not block filing", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    const district = geography.constituencies.find((row) => row.id === "C002")!;
    const completedId = new ObjectId();
    const specialId = new ObjectId();
    const completed = {
      _id: completedId,
      countryId: "TER",
      electionType: "terAssembly",
      state: "C002",
      status: "completed",
      startTurn: 1,
      primaryEndTurn: 10,
      endTurn: 20,
      totalSeats: 1,
      terenaAssemblyMandate: {
        pollDate: { year: 2028, month: 6, day: 1 },
        certification: { certifiedAt: new Date("2028-05-20T00:00:00Z"), winners: [] },
      },
    };
    const special = {
      _id: specialId,
      countryId: "TER",
      electionType: "special_terAssembly",
      state: "C002",
      status: "active",
      startTurn: 30,
      primaryEndTurn: 40,
      endTurn: 45,
      totalSeats: 1,
    };
    const staleNpp = new ObjectId();
    const residents = ["1", "2", "3"].map((party, index) => ({
      _id: new ObjectId(),
      countryId: "TER",
      name: `Live resident ${index + 1}`,
      party,
      homeState: district.plurality_province_id,
      retiredAt: null,
    }));
    memory.seed("elections", [completed, special]);
    memory.seed("npps", [
      {
        _id: staleNpp,
        countryId: "TER",
        name: "Stale Assembly nominee",
        party: "1",
        homeState: district.plurality_province_id,
        retiredAt: null,
      },
      ...residents,
    ]);
    const staleCandidateId = new ObjectId();
    memory.seed("electionCandidates", [
      {
        _id: staleCandidateId,
        electionId: completedId,
        countryId: "TER",
        isNPP: true,
        nppId: staleNpp,
        boundedNpcNomineeId: staleNpp,
        characterId: staleNpp,
        characterName: "Stale Assembly nominee",
        party: "1",
        constituencyId: "C002",
        status: "active",
        support: 50,
        enteredAt: new Date("2028-04-01T00:00:00Z"),
      },
    ]);
    const closed = await closeTerenaCompletedAssemblyCandidacies(
      db,
      new Date("2031-01-01T00:00:00Z")
    );
    expect(closed).toBe(1);
    const stale = await db.collection("electionCandidates").findOne({ _id: staleCandidateId });
    expect(stale?.status).toBe("withdrawn");
    expect(stale?.electionId.equals(completedId)).toBe(true);

    // A second stale row is left in place for the filing pass to close.
    memory.seed("electionCandidates", [
      {
        _id: new ObjectId(),
        electionId: completedId,
        countryId: "TER",
        isNPP: true,
        nppId: staleNpp,
        boundedNpcNomineeId: staleNpp,
        characterId: staleNpp,
        characterName: "Stale Assembly nominee",
        party: "1",
        constituencyId: "C002",
        status: "active",
        support: 50,
        enteredAt: new Date("2028-04-01T00:00:00Z"),
      },
    ]);
    const filed = await fileTerenaAssemblyNpcCandidates(db, {
      now: new Date("2031-01-02T00:00:00Z"),
      currentTurn: 31,
      elections: [special],
    });
    expect(filed).toBe(2);
    const activeHistorical = await db.collection("electionCandidates").countDocuments({
      electionId: completedId,
      status: "active",
    });
    expect(activeHistorical).toBe(0);
    const liveCandidates = await db
      .collection("electionCandidates")
      .find({ electionId: specialId, status: "active" })
      .toArray();
    expect(liveCandidates).toHaveLength(2);
  });

  it("transfers an eligible candidate into a by-election by closing the old row and stops at the quota", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    const district = geography.constituencies.find((row) => row.id === "C002")!;
    const regularId = new ObjectId();
    const specialId = new ObjectId();
    const regular = {
      _id: regularId,
      countryId: "TER",
      electionType: "terAssembly",
      state: "C002",
      status: "active",
      startTurn: 1,
      primaryEndTurn: 20,
      endTurn: 25,
      totalSeats: district.seats,
    };
    const special = {
      _id: specialId,
      countryId: "TER",
      electionType: "special_terAssembly",
      state: "C002",
      status: "active",
      startTurn: 2,
      primaryEndTurn: 10,
      endTurn: 12,
      totalSeats: 1,
    };
    const residents = ["1", "2", "3"].map((party, index) => ({
      _id: new ObjectId(),
      countryId: "TER",
      name: `Regular candidate ${index + 1}`,
      party,
      homeState: district.plurality_province_id,
      retiredAt: null,
    }));
    memory.seed("elections", [regular, special]);
    memory.seed("npps", residents);
    const regularRows = residents.map((npp, index) => ({
      _id: new ObjectId(),
      electionId: regularId,
      countryId: "TER",
      isNPP: true,
      nppId: npp._id,
      boundedNpcNomineeId: npp._id,
      characterId: npp._id,
      characterName: npp.name,
      party: String(index + 1),
      constituencyId: "C002",
      status: "active",
      support: 50,
      enteredAt: new Date("2031-01-01T00:00:00Z"),
    }));
    memory.seed("electionCandidates", regularRows);
    const filed = await fileTerenaAssemblyNpcCandidates(db, {
      now: new Date("2031-01-05T00:00:00Z"),
      currentTurn: 5,
      elections: [special],
    });
    expect(filed).toBe(2);
    const targetRows = await db
      .collection("electionCandidates")
      .find({ electionId: specialId, status: "active" })
      .toArray();
    expect(targetRows).toHaveLength(2);
    expect(targetRows.every((row) => row.boundedNpcNomineeId)).toBe(true);
    const oldRows = await db
      .collection("electionCandidates")
      .find({ electionId: regularId })
      .toArray();
    expect(oldRows.filter((row) => row.status === "active")).toHaveLength(1);
    expect(oldRows.filter((row) => row.status === "withdrawn")).toHaveLength(2);
    // Original candidacy custody stays on the regular contest.
    expect(oldRows.every((row) => row.electionId.equals(regularId))).toBe(true);
  });

  it("rejects special-election transfers from closed windows, future contests or completed races", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    const district = geography.constituencies.find((row) => row.id === "C002")!;
    const closedWindowId = new ObjectId();
    const futureId = new ObjectId();
    const specialId = new ObjectId();
    const closedWindow = {
      _id: closedWindowId,
      countryId: "TER",
      electionType: "terAssembly",
      state: "C002",
      status: "active",
      startTurn: 1,
      primaryEndTurn: 4,
      endTurn: 9,
      totalSeats: district.seats,
    };
    const future = {
      _id: futureId,
      countryId: "TER",
      electionType: "terAssembly",
      state: "C002",
      status: "upcoming",
      startTurn: 6,
      primaryEndTurn: 15,
      endTurn: 20,
      totalSeats: district.seats,
    };
    const special = {
      _id: specialId,
      countryId: "TER",
      electionType: "special_terAssembly",
      state: "C002",
      status: "active",
      startTurn: 2,
      primaryEndTurn: 10,
      endTurn: 12,
      totalSeats: 1,
    };
    const npps = ["1", "2"].map((party, index) => ({
      _id: new ObjectId(),
      countryId: "TER",
      name: `Blocked candidate ${index + 1}`,
      party,
      homeState: district.plurality_province_id,
      retiredAt: null,
    }));
    memory.seed("elections", [closedWindow, future, special]);
    memory.seed("npps", npps);
    memory.seed("electionCandidates", [
      {
        _id: new ObjectId(),
        electionId: closedWindowId,
        countryId: "TER",
        isNPP: true,
        nppId: npps[0]._id,
        boundedNpcNomineeId: npps[0]._id,
        characterId: npps[0]._id,
        characterName: npps[0].name,
        party: "1",
        constituencyId: "C002",
        status: "active",
        support: 50,
        enteredAt: new Date("2031-01-01T00:00:00Z"),
      },
      {
        _id: new ObjectId(),
        electionId: futureId,
        countryId: "TER",
        isNPP: true,
        nppId: npps[1]._id,
        boundedNpcNomineeId: npps[1]._id,
        characterId: npps[1]._id,
        characterName: npps[1].name,
        party: "2",
        constituencyId: "C002",
        status: "active",
        support: 50,
        enteredAt: new Date("2031-01-01T00:00:00Z"),
      },
    ]);
    const filed = await fileTerenaAssemblyNpcCandidates(db, {
      now: new Date("2031-01-05T00:00:00Z"),
      currentTurn: 5,
      elections: [special],
    });
    expect(filed).toBe(0);
    expect(
      await db.collection("electionCandidates").countDocuments({ electionId: specialId })
    ).toBe(0);
    expect(await db.collection("electionCandidates").countDocuments({ status: "active" })).toBe(2);
  });
});
