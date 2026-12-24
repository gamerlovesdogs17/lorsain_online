import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import {
  TERENA_COMMITTEES_COLLECTION,
  answerCommitteeOversightQuestion,
  askCommitteeOversightQuestion,
  castCommitteeChairBallot,
  nominateForCommitteeChair,
  processTerenaCommitteeTurn,
  submitCommitteeBillReview,
  syncTerenaCommittees,
  type TerenaCommitteeDocument,
} from "./host";
import { readTerenaCommittees } from "./read";

const NOW = new Date("2038-06-01T12:00:00Z");

function seedAssembly() {
  const { db, memory } = createTransactionalMemoryDb();
  const parties = [
    {
      _id: new ObjectId(),
      countryId: "TER",
      sequentialId: 1,
      name: "Labour Party",
      color: "#c0392b",
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      sequentialId: 2,
      name: "National Union",
      color: "#2c3e50",
    },
  ];
  const h1 = new ObjectId();
  const h2 = new ObjectId();
  const outsider = new ObjectId();
  const minister = new ObjectId();
  const n1 = new ObjectId();
  const n2 = new ObjectId();
  const term = {
    pollDate: "2038-05-16",
    assumptionDate: "2038-06-01",
    termEnd: "2042-06-01",
    cycle: 2038,
    status: "sitting",
  };
  memory.seed("politicalParties", parties);
  memory.seed("characters", [
    {
      _id: h1,
      countryId: "TER",
      name: "Mira Voss",
      party: "1",
      avatarUrl: null,
      sequentialId: 101,
    },
    { _id: h2, countryId: "TER", name: "Daro Sen", party: "2", avatarUrl: null, sequentialId: 102 },
    {
      _id: outsider,
      countryId: "TER",
      name: "Talia Ren",
      party: "1",
      avatarUrl: null,
      sequentialId: 103,
    },
    {
      _id: minister,
      countryId: "TER",
      name: "Orin Vale",
      party: "1",
      avatarUrl: null,
      sequentialId: 104,
    },
  ]);
  memory.seed("npps", [
    {
      _id: n1,
      countryId: "TER",
      name: "Sera Noll",
      party: "1",
      avatarUrl: null,
      sequentialId: 201,
      retiredAt: null,
    },
    {
      _id: n2,
      countryId: "TER",
      name: "Radek Ivo",
      party: "2",
      avatarUrl: null,
      sequentialId: 202,
      retiredAt: null,
    },
  ]);
  memory.seed("electedOfficials", [
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      characterId: h1,
      characterName: "Mira Voss",
      party: "1",
      isNPP: false,
      seatsHeld: 1,
      constituencyId: "C001",
      terenaAssemblyTerm: term,
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      characterId: h2,
      characterName: "Daro Sen",
      party: "2",
      isNPP: false,
      seatsHeld: 1,
      constituencyId: "C002",
      terenaAssemblyTerm: term,
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      nppId: n1,
      characterId: n1,
      characterName: "Sera Noll",
      party: "1",
      isNPP: true,
      seatsHeld: 1,
      constituencyId: "C003",
      terenaAssemblyTerm: term,
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      nppId: n2,
      characterId: n2,
      characterName: "Radek Ivo",
      party: "2",
      isNPP: true,
      seatsHeld: 1,
      constituencyId: "C004",
      terenaAssemblyTerm: term,
    },
  ]);
  const billId = new ObjectId();
  memory.seed("bills", [
    {
      _id: billId,
      countryId: "TER",
      title: "National Appropriations Bill",
      summary: "Annual public spending and revenue",
      category: "budget",
      status: "proposed",
      sponsorParty: "1",
      proposedAt: NOW,
    },
  ]);
  return { db, memory, h1, h2, outsider, minister, n1, n2, billId, term };
}

async function committeeDoc(
  db: ReturnType<typeof seedAssembly>["db"],
  id: string
): Promise<TerenaCommitteeDocument> {
  const doc = await db.collection<TerenaCommitteeDocument>(TERENA_COMMITTEES_COLLECTION).findOne({
    _id: id,
  });
  if (!doc) throw new Error(`Missing committee ${id}`);
  return doc;
}

describe("Terena Assembly committees host", () => {
  it("syncs six committees with party members and opens chair elections", async () => {
    const { db, h1, n1 } = seedAssembly();
    const synced = await syncTerenaCommittees(db, { now: NOW, currentTurn: 501 });
    expect(synced).toMatchObject({ committees: 6, changed: 6, termCycle: 2038 });
    const finance = await committeeDoc(db, "finance-budget");
    expect(finance.members).toHaveLength(4);
    expect(new Set(finance.members.map((row) => row.party))).toEqual(new Set(["1", "2"]));
    expect(finance.chair).toBeNull();
    expect(finance.chairElection?.status).toBe("open");
    expect(finance.chairElection?.candidates.length).toBe(2);
    const memberIds = new Set(finance.members.map((row) => row.memberId));
    for (const candidate of finance.chairElection?.candidates ?? []) {
      expect(memberIds.has(candidate.memberId)).toBe(true);
    }
    expect(new Set(finance.chairElection?.candidates.map((row) => row.party)).size).toBe(2);
    void n1;

    const again = await syncTerenaCommittees(db, { now: NOW, currentTurn: 502 });
    expect(again.changed).toBe(0);
    const readerView = await readTerenaCommittees(db, {
      currentTurn: 502,
      viewerCharacterId: h1,
    });
    expect(readerView.viewer.committees).toContain("finance-budget");
    expect(readerView.committees.find((row) => row.id === "finance-budget")?.members).toHaveLength(
      4
    );
    expect(readerView.openBills[0]?.committeeId).toBe("finance-budget");
  });

  it("lets a committee member stand, vote and win a chair election with NPC ballots counted", async () => {
    const { db, h1, h2 } = seedAssembly();
    await syncTerenaCommittees(db, { now: NOW, currentTurn: 501 });
    const nominated = await nominateForCommitteeChair(db, {
      committeeId: "finance-budget",
      characterId: h1,
      now: NOW,
      currentTurn: 501,
    });
    expect(nominated.status).toBe(200);
    const voted = await castCommitteeChairBallot(db, {
      committeeId: "finance-budget",
      characterId: h1,
      candidateId: `player:${h1.toHexString()}`,
      now: NOW,
      currentTurn: 501,
    });
    expect(voted.status).toBe(200);
    const secondVote = await castCommitteeChairBallot(db, {
      committeeId: "finance-budget",
      characterId: h2,
      candidateId: `player:${h1.toHexString()}`,
      now: NOW,
      currentTurn: 501,
    });
    expect(secondVote.status).toBe(200);
    const outsider = await castCommitteeChairBallot(db, {
      committeeId: "finance-budget",
      characterId: new ObjectId(),
      candidateId: `player:${h1.toHexString()}`,
      now: NOW,
      currentTurn: 501,
    });
    expect(outsider.status).toBe(403);

    const notYet = await processTerenaCommitteeTurn(db, { now: NOW, currentTurn: 501 });
    expect(notYet.chairsSeated).toBe(0);
    const afterVoting = await committeeDoc(db, "finance-budget");
    expect(
      afterVoting.chairElection?.ballots[
        `npp:${afterVoting.members.find((row) => row.isNPP)!.characterId}`
      ]
    ).toBeTruthy();

    const closed = await processTerenaCommitteeTurn(db, { now: NOW, currentTurn: 503 });
    expect(closed.chairElectionsClosed).toBeGreaterThanOrEqual(1);
    const finance = await committeeDoc(db, "finance-budget");
    expect(finance.chair?.memberId).toBe(`player:${h1.toHexString()}`);
    expect(finance.chairElection?.status).toBe("completed");
    expect(finance.chairElection?.winnerMemberId).toBe(`player:${h1.toHexString()}`);
    const viewer = await readTerenaCommittees(db, {
      currentTurn: 504,
      viewerCharacterId: h1,
    });
    expect(viewer.committees.find((row) => row.id === "finance-budget")?.chair?.memberId).toBe(
      `player:${h1.toHexString()}`
    );
  });

  it("records bill reviews only from committee members and on the relevant bill without changing bill status", async () => {
    const { db, memory, h1, h2, outsider, billId } = seedAssembly();
    await syncTerenaCommittees(db, { now: NOW, currentTurn: 501 });
    const denied = await submitCommitteeBillReview(db, {
      committeeId: "finance-budget",
      characterId: outsider,
      billId: billId.toHexString(),
      recommendation: "recommend_pass",
      now: NOW,
      currentTurn: 501,
    });
    expect(denied.status).toBe(403);
    const wrongCommittee = await submitCommitteeBillReview(db, {
      committeeId: "labour-social",
      characterId: h1,
      billId: billId.toHexString(),
      recommendation: "recommend_pass",
      now: NOW,
      currentTurn: 501,
    });
    expect(wrongCommittee.status).toBe(409);

    const first = await submitCommitteeBillReview(db, {
      committeeId: "finance-budget",
      characterId: h1,
      billId: billId.toHexString(),
      recommendation: "recommend_amend",
      note: "Shift spending toward rail maintenance.",
      amendmentTitle: "Rail maintenance line",
      amendmentText: "Add a protected maintenance line to the transport chapter.",
      now: NOW,
      currentTurn: 502,
    });
    expect(first.status).toBe(200);
    expect((first.body.report as { status: string }).status).toBe("pending");
    const second = await submitCommitteeBillReview(db, {
      committeeId: "finance-budget",
      characterId: h2,
      billId: billId.toHexString(),
      recommendation: "recommend_amend",
      note: "Add a reporting deadline.",
      amendmentTitle: "Quarterly reporting",
      amendmentText: "Require quarterly spending reports to the Assembly committee.",
      now: NOW,
      currentTurn: 503,
    });
    expect(second.status).toBe(200);
    expect(second.body.report).toMatchObject({
      status: "reported",
      recommendation: "recommend_amend",
      recorded: 2,
      quorum: 2,
    });
    const bill = await db.collection("bills").findOne({ _id: billId });
    expect(bill?.status).toBe("proposed");
    const finance = await committeeDoc(db, "finance-budget");
    expect(finance.reviews).toHaveLength(2);
    expect(finance.reviews[0]?.amendment?.title).toBe("Rail maintenance line");
    const view = await readTerenaCommittees(db, { currentTurn: 503, viewerCharacterId: h1 });
    const group = view.committees.find((row) => row.id === "finance-budget")?.reviews[0];
    expect(group?.report.recommendation).toBe("recommend_amend");
    expect(group?.reviews).toHaveLength(2);
    void memory;
  });

  it("opens oversight questions to committee members and accepts answers only from executive officeholders", async () => {
    const { db, memory, h1, h2, minister } = seedAssembly();
    await syncTerenaCommittees(db, { now: NOW, currentTurn: 501 });
    const asked = await askCommitteeOversightQuestion(db, {
      committeeId: "finance-budget",
      characterId: h1,
      question: "How will the ministry fund the transport maintenance backlog?",
      now: NOW,
      currentTurn: 502,
    });
    expect(asked.status).toBe(200);
    const questionId = asked.body.questionId as string;
    const nonExecutive = await answerCommitteeOversightQuestion(db, {
      committeeId: "finance-budget",
      characterId: h2,
      questionId,
      answer: "The ministry will publish a schedule next quarter.",
      now: NOW,
      currentTurn: 503,
    });
    expect(nonExecutive.status).toBe(403);
    memory.seed("cabinetMembers", [
      {
        _id: new ObjectId(),
        countryId: "TER",
        positionId: "finance",
        characterId: minister,
        characterName: "Orin Vale",
        confirmedAt: NOW,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);
    const answered = await answerCommitteeOversightQuestion(db, {
      committeeId: "finance-budget",
      characterId: minister,
      questionId,
      answer: "The ministry will publish the maintenance schedule before the next budget turn.",
      now: NOW,
      currentTurn: 504,
    });
    expect(answered.status).toBe(200);
    const view = await readTerenaCommittees(db, { currentTurn: 504, viewerCharacterId: minister });
    expect(view.viewer.canAnswerOversight).toBe(true);
    const question = view.committees.find((row) => row.id === "finance-budget")?.oversight[0];
    expect(question?.status).toBe("answered");
    expect(question?.answer).toContain("maintenance schedule");
  });

  it("archives prior-term committee membership and leadership when a new term opens", async () => {
    const { db } = seedAssembly();
    await syncTerenaCommittees(db, { now: NOW, currentTurn: 501 });
    await db.collection("electedOfficials").updateMany(
      { countryId: "TER", officeType: "terAssembly" },
      {
        $set: {
          "terenaAssemblyTerm.cycle": 2042,
          "terenaAssemblyTerm.pollDate": "2042-05-18",
          "terenaAssemblyTerm.assumptionDate": "2042-06-01",
          "terenaAssemblyTerm.termEnd": "2046-06-01",
        },
      }
    );
    const nextTerm = await syncTerenaCommittees(db, { now: NOW, currentTurn: 700 });
    expect(nextTerm.termCycle).toBe(2042);
    const finance = await committeeDoc(db, "finance-budget");
    expect(finance.termCycle).toBe(2042);
    expect(finance.termArchive).toHaveLength(1);
    expect(finance.termArchive?.[0]).toMatchObject({ termCycle: 2038, archivedTurn: 700 });
    expect(finance.termArchive?.[0]?.members).toHaveLength(4);
    expect(finance.assignmentWindow?.termCycle).toBe(2042);
  });

  it("adopts the first Assembly term cycle on legacy cycle-0 committees without replacing members", async () => {
    const { db } = seedAssembly();
    await syncTerenaCommittees(db, { now: NOW, currentTurn: 501 });
    const before = await committeeDoc(db, "finance-budget");
    expect(before.members.length).toBeGreaterThan(0);
    await db
      .collection(TERENA_COMMITTEES_COLLECTION)
      .updateMany({}, { $set: { termCycle: 0, "assignmentWindow.termCycle": 0 } });
    const upgraded = await syncTerenaCommittees(db, { now: NOW, currentTurn: 503 });
    expect(upgraded.termCycle).toBe(2038);
    const finance = await committeeDoc(db, "finance-budget");
    expect(finance.termCycle).toBe(2038);
    expect(finance.assignmentWindow?.termCycle).toBe(2038);
    expect(finance.assignmentWindow?.openedTurn).toBe(501);
    expect(finance.members.map((member) => member.memberId)).toEqual(
      before.members.map((member) => member.memberId)
    );
    expect(finance.termArchive ?? []).toHaveLength(0);
  });

  it("lets NPC committee members record bounded reviews and periodic oversight questions", async () => {
    const { db, billId } = seedAssembly();
    await syncTerenaCommittees(db, { now: NOW, currentTurn: 501 });
    const turn = await processTerenaCommitteeTurn(db, { now: NOW, currentTurn: 516 });
    expect(turn.committeesSynced).toBe(6);
    expect(turn.reviewsRecorded).toBeGreaterThanOrEqual(1);
    expect(turn.questionsAsked).toBe(1);
    const finance = await committeeDoc(db, "finance-budget");
    const review = finance.reviews.find((row) => row.billId === billId.toHexString());
    expect(review).toBeTruthy();
    expect(review?.memberId.startsWith("npp:")).toBe(true);
    expect(finance.oversight).toHaveLength(1);
    expect(finance.oversight[0]?.targetOffice).toBe("Treasury");
    expect((await db.collection("bills").findOne({ _id: billId }))?.status).toBe("proposed");
    const next = await processTerenaCommitteeTurn(db, { now: NOW, currentTurn: 517 });
    expect(next.questionsAsked).toBe(0);
    expect(next.reviewsRecorded).toBeLessThanOrEqual(6);
  });
});
