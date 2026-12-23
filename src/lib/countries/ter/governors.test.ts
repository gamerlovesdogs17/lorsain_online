import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { terenaOpeningId } from "./openingIds";
import {
  terenaGovernorRegularTimeline,
  terenaGovernorTermFor,
  terenaNextRegularGovernorPoll,
} from "./rules/governors";
import {
  castTerenaGovernorBallot,
  fileTerenaGovernorCandidacy,
  processTerenaGovernorLifecycle,
  recordTerenaGovernorVacancy,
  loadTerenaGovernorState,
} from "./governors";
import { readTerenaGovernorDisplayData } from "./governorRead";

const NOW = new Date("2029-01-01T00:00:00Z");

function fixture() {
  const { db, memory } = createTransactionalMemoryDb();
  Object.assign(db, { databaseName: "lorsain-2-test-terena-governors" });
  Object.assign(db.client, { options: { hosts: [{ host: "127.0.0.1" }] } });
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
  memory.seed("politicalParties", [
    {
      _id: new ObjectId(),
      countryId: "TER",
      sequentialId: 1,
      name: "Labour Party",
      color: "#c94b4b",
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      sequentialId: 2,
      name: "National Union",
      color: "#496f9d",
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      sequentialId: 3,
      name: "Green Alliance",
      color: "#4f8f6a",
    },
  ]);
  const ana = terenaOpeningId("npp", "NPC003");
  const nora = terenaOpeningId("npp", "NPC021");
  const partyTwo = Array.from({ length: 6 }, (_, index) => ({
    _id: new ObjectId(),
    countryId: "TER",
    name: `P12 rival ${index + 1}`,
    party: "2",
    homeState: "P12",
    retiredAt: null,
    currentOffice: null,
  }));
  const partyThree = {
    _id: new ObjectId(),
    countryId: "TER",
    name: "P12 third party",
    party: "3",
    homeState: "P12",
    retiredAt: null,
    currentOffice: null,
  };
  memory.seed("npps", [
    {
      _id: ana,
      countryId: "TER",
      name: "Ana Mirev",
      party: "1",
      homeState: "P12",
      retiredAt: null,
      currentOffice: null,
      sequentialId: 101,
    },
    {
      _id: nora,
      countryId: "TER",
      name: "Nora Sarin",
      party: "1",
      homeState: "P09",
      retiredAt: null,
      currentOffice: null,
      sequentialId: 102,
    },
    ...partyTwo,
    partyThree,
  ]);
  const player = new ObjectId();
  const outsider = new ObjectId();
  memory.seed("characters", [
    {
      _id: player,
      countryId: "TER",
      name: "Player Candidate",
      party: "1",
      homeState: "P12",
      currentOffice: null,
      sequentialId: 9001,
    },
    {
      _id: outsider,
      countryId: "TER",
      name: "Outsider",
      party: "1",
      homeState: "P09",
      currentOffice: null,
      sequentialId: 9002,
    },
  ]);
  return { db, memory, ana, nora, player, outsider, partyTwo };
}

describe("native Terena provincial governors", () => {
  it("seeds 21 governorships, mirrors officeholders and exposes the public directory", async () => {
    const f = fixture();
    await processTerenaGovernorLifecycle(f.db, NOW, 1);
    const state = await loadTerenaGovernorState(f.db);
    expect(state?.current.P12?.holderName).toBe("Ana Mirev");
    expect(state?.current.P09?.holderName).toBe("Nora Sarin");
    expect(state?.current.P01?.status).toBe("vacant");
    expect(Object.keys(state?.current ?? {})).toHaveLength(21);

    const officials = await f.db
      .collection("electedOfficials")
      .find({ countryId: "TER", officeType: "governor" })
      .toArray();
    expect(officials).toHaveLength(2);
    expect(officials.find((row) => row.state === "P12")?.nppId?.equals(f.ana)).toBe(true);
    const ana = await f.db.collection("npps").findOne({ _id: f.ana });
    expect(ana?.currentOffice).toEqual({ type: "governor", state: "P12" });

    const data = await readTerenaGovernorDisplayData(f.db, NOW);
    expect(data.provinces).toHaveLength(21);
    const p12 = data.provinces.find((row) => row.provinceId === "P12")!;
    expect(p12.governor?.holder.name).toBe("Ana Mirev");
    expect(p12.governor?.holder.partyName).toBe("Labour Party");
    expect(p12.governor?.holder.href).toContain("/politicians/npp/");
    expect(data.provinces.find((row) => row.provinceId === "P01")?.governor).toBeNull();
  });

  it("runs filing, human voting, NPC voting, certification and assumption", async () => {
    const f = fixture();
    await processTerenaGovernorLifecycle(f.db, NOW, 1);
    const pollDate = terenaNextRegularGovernorPoll({
      startingYear: 2028,
      afterPollDate: "2026-05-10",
    });
    expect(pollDate).toBe("2030-05-12");
    const timeline = terenaGovernorRegularTimeline({ startingYear: 2028, pollDate });

    const scheduled = await processTerenaGovernorLifecycle(f.db, NOW, timeline.startTurn);
    expect(scheduled.electionsScheduled).toBe(21);
    expect(scheduled.candidaciesFiled).toBeGreaterThanOrEqual(4);
    let state = await loadTerenaGovernorState(f.db);
    const election = state!.elections.find(
      (row) => row.provinceId === "P12" && row.pollDate === pollDate
    )!;
    expect(election.status).toBe("active");
    expect(election.candidacies.length).toBeGreaterThanOrEqual(2);
    expect(election.candidacies.every((row) => row.source === "npc")).toBe(true);

    const outsiderFiling = await fileTerenaGovernorCandidacy(f.db, {
      provinceId: "P12",
      actor: { kind: "player", id: f.outsider },
      now: NOW,
      currentTurn: timeline.startTurn,
    });
    expect(outsiderFiling.allowed).toBe(false);

    const filed = await fileTerenaGovernorCandidacy(f.db, {
      provinceId: "P12",
      actor: { kind: "player", id: f.player },
      now: NOW,
      currentTurn: timeline.startTurn,
    });
    expect(filed.allowed).toBe(true);
    if (!filed.allowed) throw new Error("filing failed");
    expect(filed.applied).toBe(true);
    const replay = await fileTerenaGovernorCandidacy(f.db, {
      provinceId: "P12",
      actor: { kind: "player", id: f.player },
      now: NOW,
      currentTurn: timeline.startTurn,
    });
    expect(replay).toMatchObject({ allowed: true, applied: false, electionId: election.id });

    const activeIds = [...election.candidacies.map((row) => row.id), filed.candidacyId];
    const ballot = await castTerenaGovernorBallot(f.db, {
      electionId: election.id,
      voterCharacterId: f.player,
      rankings: [filed.candidacyId, ...activeIds.filter((id) => id !== filed.candidacyId)],
      now: NOW,
      currentTurn: timeline.primaryEndTurn,
    });
    expect(ballot).toEqual({ allowed: true, applied: true });
    expect(
      await castTerenaGovernorBallot(f.db, {
        electionId: election.id,
        voterCharacterId: f.player,
        rankings: [filed.candidacyId],
        now: NOW,
        currentTurn: timeline.primaryEndTurn,
      })
    ).toMatchObject({ allowed: false });
    expect(
      await castTerenaGovernorBallot(f.db, {
        electionId: election.id,
        voterCharacterId: f.outsider,
        rankings: [filed.candidacyId],
        now: NOW,
        currentTurn: timeline.primaryEndTurn,
      })
    ).toMatchObject({ allowed: false });

    const atClose = await processTerenaGovernorLifecycle(f.db, NOW, timeline.endTurn);
    expect(atClose.electionsCertified).toBeGreaterThanOrEqual(1);
    state = await loadTerenaGovernorState(f.db);
    const counted = state!.elections.find((row) => row.id === election.id)!;
    expect(counted.status).toBe("completed");
    expect(counted.count?.resolved).toBe(true);
    expect(counted.winnerIdentity).toBeTruthy();
    expect(counted.ballots[`player:${f.player.toHexString()}`]?.source).toBe("human");
    const winnerCandidacy = counted.candidacies.find((row) => row.status === "elected")!;
    expect(winnerCandidacy.party).toBe("2");

    const atAssumption = await processTerenaGovernorLifecycle(f.db, NOW, timeline.assumptionTurn);
    expect(atAssumption.governorsSeated).toBeGreaterThanOrEqual(1);
    state = await loadTerenaGovernorState(f.db);
    const seated = state!.current.P12!;
    expect(seated.status).toBe("sitting");
    expect(seated.source).toBe("native_election");
    expect(seated.holderIdentity).toBe(counted.winnerIdentity);
    expect(
      state!.history.some(
        (row) =>
          row.provinceId === "P12" && row.holderName === "Ana Mirev" && row.status === "ended"
      )
    ).toBe(true);

    const officials = await f.db
      .collection("electedOfficials")
      .find({ countryId: "TER", officeType: "governor", state: "P12" })
      .toArray();
    expect(officials).toHaveLength(1);
    expect(officials[0]!.characterName).toBe(seated.holderName);
    expect((await f.db.collection("npps").findOne({ _id: f.ana }))?.currentOffice).toBeNull();
    const winnerNpp = await f.db.collection("npps").findOne({ _id: new ObjectId(seated.nppId!) });
    expect(winnerNpp?.currentOffice).toEqual({ type: "governor", state: "P12" });

    const data = await readTerenaGovernorDisplayData(f.db, NOW);
    const p12 = data.provinces.find((row) => row.provinceId === "P12")!;
    expect(p12.governor?.holder.name).toBe(seated.holderName);
    expect(p12.history.length).toBeGreaterThanOrEqual(1);
  });

  it("records a vacancy, schedules a by-election, and seats the remainder-term winner", async () => {
    const f = fixture();
    await processTerenaGovernorLifecycle(f.db, NOW, 1);
    const vacancy = await recordTerenaGovernorVacancy(f.db, {
      provinceId: "P09",
      vacancyDate: "2028-07-01",
      reason: "resignation",
      now: new Date("2028-07-01T00:00:00Z"),
      currentTurn: 10,
    });
    expect(vacancy.allowed).toBe(true);
    if (!vacancy.allowed) throw new Error("vacancy failed");
    expect(vacancy.calendar.specialRequired).toBe(true);
    expect(vacancy.calendar.actingGovernorIdentity).toBeNull();
    let state = await loadTerenaGovernorState(f.db);
    expect(state!.current.P09?.status).toBe("vacant");
    expect(
      await f.db
        .collection("electedOfficials")
        .countDocuments({ countryId: "TER", officeType: "governor", state: "P09" })
    ).toBe(0);
    expect((await f.db.collection("npps").findOne({ _id: f.nora }))?.currentOffice).toBeNull();
    expect(
      state!.history.some((row) => row.provinceId === "P09" && row.endedReason === "resignation")
    ).toBe(true);

    const startTurn = 20;
    const scheduled = await processTerenaGovernorLifecycle(f.db, NOW, startTurn);
    expect(scheduled.electionsScheduled).toBeGreaterThanOrEqual(1);
    state = await loadTerenaGovernorState(f.db);
    const special = state!.elections.find(
      (row) => row.provinceId === "P09" && row.reason === "vacancy"
    )!;
    expect(special.status).toBe("active");
    expect(special.termEnd).toBe("2030-06-01");
    expect(special.candidacies.length).toBeGreaterThanOrEqual(1);

    const finished = await processTerenaGovernorLifecycle(f.db, NOW, startTurn + 10);
    expect(finished.governorsSeated).toBeGreaterThanOrEqual(1);
    state = await loadTerenaGovernorState(f.db);
    expect(state!.current.P09?.status).toBe("sitting");
    expect(state!.current.P09?.source).toBe("native_election");
    expect(state!.current.P09?.termEnd).toBe("2030-06-01");
    expect(state!.current.P09?.vacancy).toBeUndefined();
    expect(
      await f.db
        .collection("electedOfficials")
        .countDocuments({ countryId: "TER", officeType: "governor", state: "P09" })
    ).toBe(1);
  });

  it("refuses a second regular poll for a province that already has one", async () => {
    const f = fixture();
    await processTerenaGovernorLifecycle(f.db, NOW, 1);
    const pollDate = terenaNextRegularGovernorPoll({
      startingYear: 2028,
      afterPollDate: "2026-05-10",
    });
    const timeline = terenaGovernorRegularTimeline({ startingYear: 2028, pollDate });
    expect(terenaGovernorTermFor(pollDate).cycle).toBe(2030);
    await processTerenaGovernorLifecycle(f.db, NOW, timeline.startTurn);
    const again = await processTerenaGovernorLifecycle(f.db, NOW, timeline.startTurn + 1);
    expect(again.electionsScheduled).toBe(0);
  });
});
