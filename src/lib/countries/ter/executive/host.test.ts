import { describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import {
  appointTerenaMinister,
  castTerenaRegulationVote,
  castTerenaTreatyVote,
  issueTerenaRegulation,
  processTerenaExecutiveLifecycle,
  proposeTerenaTreaty,
  removeTerenaMinister,
} from "./host";
import { readTerenaExecutiveState, type TerenaExecutiveState } from "./state";
import { TERENA_REGULATION_REVIEW_TURNS, TERENA_TREATY_REVIEW_TURNS } from "./rules";

const NOW = new Date("2031-01-01T00:00:00Z");

function fixture(
  options: {
    includeBill?: boolean;
    includeFinance?: boolean;
    fillOtherMinistersWithHumans?: boolean;
  } = {}
) {
  const { db, memory } = createTransactionalMemoryDb();
  const ids = {
    presidentNpp: new ObjectId(),
    governmentNpp: new ObjectId(),
    oppositionNpp: new ObjectId(),
    candidateNpp: new ObjectId(),
    financeMember: new ObjectId(),
    humanAssembly: new ObjectId(),
    humanNominee: new ObjectId(),
    presidentOfficial: new ObjectId(),
    bill: new ObjectId(),
  };
  memory.seed("countryGameStates", [{ _id: "TER", approvalRating: 35, updatedAt: NOW }]);
  memory.seed("gameState", [
    {
      _id: "current",
      preset: "2028-default",
      startingYear: 2028,
      currentTurn: 1,
      preIteration: { active: false },
      preIterationTurns: 0,
    },
  ]);
  memory.seed("npps", [
    {
      _id: ids.presidentNpp,
      countryId: "TER",
      name: "President Sera Talin",
      party: "5",
      policies: { economic: 3, social: 2 },
      currentOffice: { type: "president" },
      politicalInfluence: 80,
      favorability: 55,
      personality: { loyalty: 60, ambition: 70 },
      retiredAt: null,
    },
    {
      _id: ids.governmentNpp,
      countryId: "TER",
      name: "Minister Mira Voss",
      party: "5",
      policies: { economic: 3, social: 2 },
      currentOffice: { type: "parliamentaryCabinet", positionId: "minister_of_finance" },
      politicalInfluence: 60,
      favorability: 55,
      personality: { loyalty: 70, ambition: 55 },
      retiredAt: null,
    },
    {
      _id: ids.oppositionNpp,
      countryId: "TER",
      name: "Opposition Leader Daren Sol",
      party: "2",
      policies: { economic: -5, social: -4 },
      currentOffice: { type: "terAssembly", state: "P01" },
      politicalInfluence: 65,
      favorability: 50,
      personality: { loyalty: 55, ambition: 65 },
      retiredAt: null,
    },
    {
      _id: ids.candidateNpp,
      countryId: "TER",
      name: "Backbencher Tomas Reed",
      party: "5",
      policies: { economic: 2, social: 2 },
      currentOffice: null,
      politicalInfluence: 70,
      favorability: 60,
      personality: { loyalty: 68, ambition: 60 },
      retiredAt: null,
    },
  ]);
  memory.seed("characters", [
    {
      _id: ids.humanAssembly,
      countryId: "TER",
      name: "Deputy Liora Venn",
      party: "1",
      policies: { economic: -5, social: -4 },
    },
    {
      _id: ids.humanNominee,
      countryId: "TER",
      name: "Councillor Nera Holt",
      party: "1",
      policies: { economic: -2, social: -1 },
    },
  ]);
  memory.seed("electedOfficials", [
    {
      _id: ids.presidentOfficial,
      countryId: "TER",
      officeType: "president",
      state: "TER",
      characterName: "President Sera Talin",
      party: "5",
      isNPP: true,
      nppId: ids.presidentNpp,
      characterId: null,
      seatsHeld: 1,
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      state: "P01",
      constituencyId: "C001",
      characterName: "Minister Mira Voss",
      party: "5",
      isNPP: true,
      nppId: ids.governmentNpp,
      characterId: null,
      seatsHeld: 209,
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      state: "P02",
      constituencyId: "C002",
      characterName: "Opposition Leader Daren Sol",
      party: "2",
      isNPP: true,
      nppId: ids.oppositionNpp,
      characterId: null,
      seatsHeld: 210,
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      state: "P01",
      constituencyId: "C003",
      characterName: "Deputy Liora Venn",
      party: "1",
      isNPP: false,
      nppId: null,
      characterId: ids.humanAssembly,
      seatsHeld: 1,
    },
  ]);
  const cabinetRows: Record<string, unknown>[] = [];
  if (options.includeFinance !== false) {
    cabinetRows.push({
      _id: ids.financeMember,
      countryId: "TER",
      positionId: "minister_of_finance",
      characterId: null,
      characterName: "Minister Mira Voss",
      party: "5",
      isNPP: true,
      nppId: ids.governmentNpp,
      appointedByPresidentId: ids.presidentNpp,
      appointedByCharacterId: ids.presidentNpp,
      appointedAt: NOW,
      confirmedAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
      ministerialActions: 8,
    });
  }
  if (options.fillOtherMinistersWithHumans !== false) {
    const otherPositions = [
      "minister_of_foreign_affairs",
      "minister_of_defence",
      "minister_of_justice",
      "minister_of_interior",
      "minister_of_economy",
      "minister_of_labour",
      "minister_of_health",
      "minister_of_education",
      "minister_of_transport",
      "minister_of_energy",
      "minister_of_agriculture",
    ];
    for (const positionId of otherPositions) {
      cabinetRows.push({
        _id: new ObjectId(),
        countryId: "TER",
        positionId,
        characterId: ids.humanNominee,
        characterName: "Councillor Nera Holt",
        party: "1",
        isNPP: false,
        appointedByPresidentId: ids.presidentNpp,
        appointedByCharacterId: ids.presidentNpp,
        appointedAt: NOW,
        confirmedAt: NOW,
        createdAt: NOW,
        updatedAt: NOW,
        ministerialActions: 8,
      });
    }
  }
  memory.seed("cabinetMembers", cabinetRows);
  if (options.includeBill) {
    memory.seed("bills", [
      {
        _id: ids.bill,
        countryId: "TER",
        title: "Public Services Appropriations Act",
        status: "proposed",
        originChamber: "terAssembly",
        currentChamber: "terAssembly",
        floorLeadershipGate: true,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);
  }
  return { db, memory, ids };
}

async function stateOf(db: Db): Promise<TerenaExecutiveState> {
  return readTerenaExecutiveState(db);
}

describe("Terena executive cabinet commands", () => {
  it("appoints and replaces a minister, then removes them with office restoration", async () => {
    const f = fixture();
    const denied = await appointTerenaMinister(f.db, {
      actorId: f.ids.humanAssembly,
      actorKind: "character",
      positionId: "minister_of_health",
      appointeeKind: "npp",
      appointeeId: f.ids.candidateNpp,
      now: NOW,
      currentTurn: 1,
    });
    expect(denied.status).toBe(403);

    const replaced = await appointTerenaMinister(f.db, {
      actorId: f.ids.presidentNpp,
      actorKind: "npp",
      positionId: "minister_of_finance",
      appointeeKind: "npp",
      appointeeId: f.ids.candidateNpp,
      now: NOW,
      currentTurn: 1,
    });
    expect(replaced.status).toBe(200);
    expect(replaced.body).toMatchObject({
      positionId: "minister_of_finance",
      replaced: "Minister Mira Voss",
    });
    const finance = await f.db
      .collection("cabinetMembers")
      .findOne({ countryId: "TER", positionId: "minister_of_finance" });
    expect(finance?.nppId).toEqual(f.ids.candidateNpp);
    const oldHolder = await f.db.collection("npps").findOne({ _id: f.ids.governmentNpp });
    expect(oldHolder?.currentOffice).toMatchObject({
      type: "terAssembly",
      state: "P01",
      constituencyId: "C001",
    });
    const newHolder = await f.db.collection("npps").findOne({ _id: f.ids.candidateNpp });
    expect(newHolder?.currentOffice).toEqual({
      type: "parliamentaryCabinet",
      positionId: "minister_of_finance",
    });
    const state = await stateOf(f.db);
    expect(state.cabinetHistory).toHaveLength(1);
    expect(state.cabinetHistory[0]).toMatchObject({
      type: "replaced",
      positionId: "minister_of_finance",
      previousHolderName: "Minister Mira Voss",
    });

    const removed = await removeTerenaMinister(f.db, {
      actorId: f.ids.presidentNpp,
      actorKind: "npp",
      positionId: "minister_of_finance",
      reason: "Cabinet reshuffle",
      now: NOW,
      currentTurn: 2,
    });
    expect(removed.status).toBe(200);
    expect(
      await f.db
        .collection("cabinetMembers")
        .countDocuments({ countryId: "TER", positionId: "minister_of_finance" })
    ).toBe(0);
    const removedHolder = await f.db.collection("npps").findOne({ _id: f.ids.candidateNpp });
    expect(removedHolder?.currentOffice).toBeUndefined();
    const afterRemoval = await stateOf(f.db);
    expect(afterRemoval.vacancySince.minister_of_finance?.turn).toBe(2);
  });

  it("fills a vacancy with an NPC President after the grace period", async () => {
    const f = fixture({
      includeFinance: false,
      fillOtherMinistersWithHumans: false,
    });
    const first = await processTerenaExecutiveLifecycle(f.db, NOW, 1);
    expect(first.vacanciesDetected).toBe(0);
    expect(first.vacanciesFilled).toBe(0);
    const scheduled = await stateOf(f.db);
    expect(scheduled.vacancySince.minister_of_foreign_affairs?.turn).toBe(1);

    const later = new Date(NOW.getTime() + 2 * 86_400_000);
    const second = await processTerenaExecutiveLifecycle(f.db, later, 3);
    expect(second.vacanciesFilled).toBe(1);
    const foreign = await f.db
      .collection("cabinetMembers")
      .findOne({ countryId: "TER", positionId: "minister_of_foreign_affairs" });
    expect(foreign?.nppId).toEqual(f.ids.candidateNpp);
    const holder = await f.db.collection("npps").findOne({ _id: f.ids.candidateNpp });
    expect(holder?.currentOffice).toEqual({
      type: "parliamentaryCabinet",
      positionId: "minister_of_foreign_affairs",
    });
  });
});

describe("Terena executive regulations and treaties", () => {
  it("issues instruments, gets human review votes and lets the host tally Assembly review", async () => {
    const f = fixture();
    const issued = await issueTerenaRegulation(f.db, {
      actorId: f.ids.presidentNpp,
      actorKind: "npp",
      kind: "major_regulation",
      title: "Public procurement standards",
      text: "Set clear publication rules for procurement decisions and contract awards.",
      legalBasis: "Constitution and executive authority",
      scope: "president",
      now: NOW,
      currentTurn: 1,
    });
    expect(issued.status).toBe(201);
    expect(issued.body).toMatchObject({
      status: "under_review",
      requiresAssemblyReview: true,
      reviewEndsTurn: 1 + TERENA_REGULATION_REVIEW_TURNS,
      seatsRequired: 210,
    });
    const regulationId = new ObjectId(String(issued.body.regulationId));
    const humanVote = await castTerenaRegulationVote(f.db, {
      characterId: f.ids.humanAssembly,
      regulationId,
      choice: "uphold",
      now: NOW,
      currentTurn: 2,
    });
    expect(humanVote.status).toBe(200);
    const duplicate = await castTerenaRegulationVote(f.db, {
      characterId: f.ids.humanAssembly,
      regulationId,
      choice: "uphold",
      now: NOW,
      currentTurn: 2,
    });
    expect(duplicate.body).toMatchObject({ recorded: false });
    const conflict = await castTerenaRegulationVote(f.db, {
      characterId: f.ids.humanAssembly,
      regulationId,
      choice: "annul",
      now: NOW,
      currentTurn: 2,
    });
    expect(conflict.status).toBe(409);

    const resolvedNow = new Date(NOW.getTime() + 8 * 86_400_000);
    const result = await processTerenaExecutiveLifecycle(f.db, resolvedNow, 9);
    expect(result.regulationsResolved).toBe(1);
    expect(result.regulationsAnnulled).toBe(1);
    const state = await stateOf(f.db);
    const resolved = state.regulations.find((row) => row._id.equals(regulationId));
    expect(resolved?.status).toBe("annulled");
    expect(resolved?.votes[`player:${f.ids.humanAssembly.toHexString()}`]?.choice).toBe("uphold");
    expect(resolved?.tally).toMatchObject({
      totalSeats: 420,
      seatsFor: 210,
      seatsAgainst: 210,
      seatsAbstain: 0,
      seatsNotVoting: 0,
      thresholdMet: true,
    });
  });

  it("limits active directives and rejects issuance by an unauthorized holder", async () => {
    const f = fixture();
    const denied = await issueTerenaRegulation(f.db, {
      actorId: f.ids.humanAssembly,
      actorKind: "character",
      kind: "directive",
      title: "Assembly staff instruction",
      text: "This actor does not hold executive authority to issue directives.",
      legalBasis: "None",
      scope: "president",
      now: NOW,
      currentTurn: 1,
    });
    expect(denied.status).toBe(403);

    for (let index = 0; index < 2; index += 1) {
      const issued = await issueTerenaRegulation(f.db, {
        actorId: f.ids.presidentNpp,
        actorKind: "npp",
        kind: "directive",
        title: `Administrative review ${index + 1}`,
        text: "Direct officials to review processing times within existing appropriations.",
        legalBasis: "Constitution and executive authority",
        scope: "president",
        now: NOW,
        currentTurn: 1,
      });
      expect(issued.status).toBe(201);
      expect(issued.body).toMatchObject({ status: "effective", requiresAssemblyReview: false });
    }
    const limited = await issueTerenaRegulation(f.db, {
      actorId: f.ids.presidentNpp,
      actorKind: "npp",
      kind: "directive",
      title: "Administrative review three",
      text: "Direct officials to review processing times within existing appropriations.",
      legalBasis: "Constitution and executive authority",
      scope: "president",
      now: NOW,
      currentTurn: 1,
    });
    expect(limited.status).toBe(409);
  });

  it("proposes a treaty, records human votes and ratifies at the Assembly threshold", async () => {
    const f = fixture();
    const proposed = await proposeTerenaTreaty(f.db, {
      actorId: f.ids.presidentNpp,
      actorKind: "npp",
      title: "Valen Trade Facilitation Treaty",
      summary: "Reduces customs delays on selected agricultural and manufactured goods.",
      partner: "Republic of Oria",
      category: "trade",
      now: NOW,
      currentTurn: 1,
    });
    expect(proposed.status).toBe(201);
    expect(proposed.body).toMatchObject({
      status: "voting",
      requiresAssemblyApproval: true,
      votingStartsTurn: 1,
      votingEndsTurn: 1 + TERENA_TREATY_REVIEW_TURNS,
      seatsRequired: 210,
    });
    const treatyId = new ObjectId(String(proposed.body.treatyId));
    const humanVote = await castTerenaTreatyVote(f.db, {
      characterId: f.ids.humanAssembly,
      treatyId,
      choice: "ratify",
      now: NOW,
      currentTurn: 2,
    });
    expect(humanVote.status).toBe(200);
    const resolvedNow = new Date(NOW.getTime() + 3 * 86_400_000);
    const result = await processTerenaExecutiveLifecycle(f.db, resolvedNow, 4);
    expect(result.treatiesResolved).toBe(1);
    expect(result.treatiesRatified).toBe(1);
    const state = await stateOf(f.db);
    const treaty = state.treaties.find((row) => row._id.equals(treatyId));
    expect(treaty?.status).toBe("ratified");
    expect(treaty?.votes[`player:${f.ids.humanAssembly.toHexString()}`]?.choice).toBe("ratify");
    expect(treaty?.tally).toMatchObject({
      totalSeats: 420,
      seatsFor: 210,
      seatsAgainst: 210,
      seatsAbstain: 0,
      seatsNotVoting: 0,
      thresholdMet: true,
    });
  });
});

describe("Terena autonomous executive activity", () => {
  it("runs cooldown-bound NPC ministerial directives and designates NPC priority business", async () => {
    const f = fixture({ includeBill: true });
    const first = await processTerenaExecutiveLifecycle(f.db, NOW, 1);
    expect(first.npcMinisterActions).toBe(1);
    expect(first.npcPrioritiesDesignated).toBe(1);
    let state = await stateOf(f.db);
    expect(state.regulations).toHaveLength(1);
    expect(state.regulations[0]).toMatchObject({
      scope: "minister_of_finance",
      kind: "directive",
      status: "effective",
      issuerKind: "npp",
    });
    const bill = await f.db.collection("bills").findOne({ _id: f.ids.bill });
    expect(bill?.terenaPriority).toMatchObject({ year: 2028 });
    const financeAfter = await f.db
      .collection("cabinetMembers")
      .findOne({ _id: f.ids.financeMember });
    expect(financeAfter?.ministerialActions).toBe(7);

    const cooldown = await processTerenaExecutiveLifecycle(
      f.db,
      new Date(NOW.getTime() + 86_400_000),
      2
    );
    expect(cooldown.npcMinisterActions).toBe(0);
    expect(cooldown.npcPrioritiesDesignated).toBe(0);

    const second = await processTerenaExecutiveLifecycle(
      f.db,
      new Date(NOW.getTime() + 4 * 86_400_000),
      5
    );
    expect(second.npcMinisterActions).toBe(1);
    state = await stateOf(f.db);
    expect(state.regulations).toHaveLength(2);
    expect(state.npcActions[`cabinet:${f.ids.financeMember.toHexString()}`]?.count).toBe(2);
  });

  it("caps active directives before the minister issues a third instrument", async () => {
    const f = fixture();
    await processTerenaExecutiveLifecycle(f.db, NOW, 1);
    await processTerenaExecutiveLifecycle(f.db, new Date(NOW.getTime() + 4 * 86_400_000), 5);
    const third = await processTerenaExecutiveLifecycle(
      f.db,
      new Date(NOW.getTime() + 8 * 86_400_000),
      9
    );
    expect(third.npcMinisterActions).toBe(0);
    const state = await stateOf(f.db);
    expect(state.regulations.filter((row) => row.status === "effective")).toHaveLength(2);
  });
});

describe("Terena NPC cabinet safeguards", () => {
  it("does not appoint ministers when the constitutional order uses a party slate", async () => {
    const f = fixture({ includeFinance: false, fillOtherMinistersWithHumans: false });
    await f.db.collection("countryGameStates").updateOne(
      { _id: "TER" as never },
      {
        $set: {
          terenaConstitutional: {
            proposals: [],
            ratified: [
              {
                proposalId: "test-party-slate",
                subjectId: "art6_cabinet_formation",
                articleId: "ARTICLE_VI",
                targetClauseId: "ART_VI_S1_C1",
                alternativeId: "party_slate",
                title: "Ministerial slate determined by governing party",
                clauseText: "The Council of Ministers is constituted by the governing party slate.",
                priorClauseText: "The President appoints Ministers.",
                ratifiedTurn: 1,
                ratifiedDate: "2028-02-01",
                orderPatch: { cabinetFormation: "party_slate" },
              },
            ],
          },
        },
      }
    );
    const result = await processTerenaExecutiveLifecycle(
      f.db,
      new Date(NOW.getTime() + 2 * 86_400_000),
      3
    );
    expect(result.vacanciesFilled).toBe(0);
    expect(await f.db.collection("cabinetMembers").countDocuments({ countryId: "TER" })).toBe(0);
  });

  it("does not spend ministerial actions when the action pool is exhausted", async () => {
    const f = fixture();
    await f.db
      .collection("cabinetMembers")
      .updateOne({ _id: f.ids.financeMember }, { $set: { ministerialActions: 0 } });
    const first = await processTerenaExecutiveLifecycle(f.db, NOW, 1);
    expect(first.npcMinisterActions).toBe(0);
    expect((await stateOf(f.db)).regulations).toHaveLength(0);

    await f.db
      .collection("cabinetMembers")
      .updateOne({ _id: f.ids.financeMember }, { $set: { ministerialActions: 1 } });
    const second = await processTerenaExecutiveLifecycle(
      f.db,
      new Date(NOW.getTime() + 86_400_000),
      2
    );
    expect(second.npcMinisterActions).toBe(1);
    const finance = await f.db.collection("cabinetMembers").findOne({ _id: f.ids.financeMember });
    expect(finance?.ministerialActions).toBe(0);
    const third = await processTerenaExecutiveLifecycle(
      f.db,
      new Date(NOW.getTime() + 5 * 86_400_000),
      6
    );
    expect(third.npcMinisterActions).toBe(0);
    expect((await stateOf(f.db)).regulations).toHaveLength(1);
  });
});
