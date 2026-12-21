import { describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { terenaOpeningId } from "./openingIds";
import { terenaCivilDateTurn } from "./rules/presidentialElection";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import {
  castTerenaJusticeCaseVote,
  castTerenaJusticeConfirmationBallot,
  decideTerenaConstitutionalCase,
  ensureTerenaConstitutionalCourt,
  fileTerenaConstitutionalCase,
  nominateTerenaJustice,
  processTerenaCourtVacancies,
  resolveTerenaJusticeConfirmation,
} from "./judicial";

vi.mock("@/lib/news", () => ({
  createSystemNewsPost: vi.fn().mockResolvedValue(undefined),
}));

const OPENING_JUSTICES = [
  { id: "NPC020", name: "Elian Mora" },
  { id: "NPC991", name: "Vespa Narev" },
  { id: "NPC992", name: "Fedor Havel" },
  { id: "NPC993", name: "Elian Pavlic" },
  { id: "NPC994", name: "Zlata Nerath" },
  { id: "NPC995", name: "Milaia Vlahovic" },
  { id: "NPC996", name: "Sonia Selvik" },
  { id: "NPC997", name: "Belma Kerrin" },
  { id: "NPC998", name: "Klara Wex" },
];

function fixture() {
  const { db, memory } = createTransactionalMemoryDb();
  Object.assign(db, { databaseName: "lorsain-2-test-terena-continuity-judicial" });
  Object.assign(db.client, { options: { hosts: [{ host: "127.0.0.1" }] } });
  const now = new Date("2028-01-01T00:00:00Z");
  const presidentNpp = new ObjectId();
  const assemblyNpp = new ObjectId();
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
  memory.seed(
    "npps",
    OPENING_JUSTICES.map((justice) => ({
      _id: terenaOpeningId("npp", justice.id),
      countryId: "TER",
      name: justice.name,
      party: "independent",
      retiredAt: null,
      currentOffice: null,
    }))
  );
  memory.seed("electedOfficials", [
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "president",
      nppId: presidentNpp,
      characterId: null,
      isNPP: true,
      seatsHeld: 1,
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      nppId: assemblyNpp,
      characterId: null,
      isNPP: true,
      seatsHeld: 420,
      constituencyId: "C001",
    },
  ]);
  return { db, memory, now, presidentNpp, assemblyNpp };
}

describe("native Terena Constitutional Court", () => {
  it("seats canonical Justices, expires a term, confirms a new appointment and decides review", async () => {
    const f = fixture();
    const ensured = await ensureTerenaConstitutionalCourt(f.db, f.now);
    expect(ensured.seated).toBe(9);
    const seated = await electedOfficialsCollection(f.db)
      .find({ countryId: "TER", officeType: "constitutional_court_justice" })
      .sort({ courtSeatIndex: 1 })
      .toArray();
    expect(seated).toHaveLength(9);
    expect(seated[0]).toMatchObject({ courtChief: true, characterName: "Elian Mora" });
    expect(
      (await f.db.collection("npps").findOne({ _id: terenaOpeningId("npp", "NPC020") }))
        ?.currentOffice
    ).toEqual({ type: "constitutional_court_justice" });

    const vacancyTurn = Math.ceil(terenaCivilDateTurn("2029-06-01", 2028));
    const vacancy = await processTerenaCourtVacancies(f.db, f.now, vacancyTurn);
    expect(vacancy.vacancies).toBe(1);
    const vacantSeat = await electedOfficialsCollection(f.db).findOne({
      countryId: "TER",
      officeType: "constitutional_court_justice",
      courtSeatIndex: 1,
    });
    expect(vacantSeat).toMatchObject({ seatsHeld: 0, characterName: "Vacant" });
    expect(
      (await f.db.collection("npps").findOne({ _id: terenaOpeningId("npp", "NPC991") }))
        ?.currentOffice
    ).toBeNull();

    const nomineeId = new ObjectId();
    f.memory.seed("npps", [
      {
        _id: nomineeId,
        countryId: "TER",
        name: "New Constitutional Justice",
        party: "independent",
        retiredAt: null,
        currentOffice: null,
      },
    ]);
    const nomination = await nominateTerenaJustice(f.db, {
      seatIndex: 1,
      nominee: { kind: "npp", id: nomineeId },
      turn: vacancyTurn + 1,
      date: "2029-06-02",
      now: f.now,
    });
    expect(nomination.ok).toBe(true);
    if (!nomination.ok) return;
    const ballot = await castTerenaJusticeConfirmationBallot(f.db, {
      nominationId: nomination.nomination.id,
      voterKey: `npp:${f.assemblyNpp.toHexString()}`,
      vote: "for",
      turn: vacancyTurn + 1,
      now: f.now,
    });
    expect(ballot.ok).toBe(true);
    const confirmed = await resolveTerenaJusticeConfirmation(f.db, {
      nominationId: nomination.nomination.id,
      turn: vacancyTurn + 2,
      date: "2029-06-03",
      now: f.now,
    });
    expect(confirmed.ok && confirmed.confirmed).toBe(true);
    const replacement = await electedOfficialsCollection(f.db).findOne({
      countryId: "TER",
      officeType: "constitutional_court_justice",
      courtSeatIndex: 1,
    });
    expect(replacement).toMatchObject({
      nppId: nomineeId,
      characterName: "New Constitutional Justice",
      seatsHeld: 1,
    });
    expect(replacement?.termEnds?.toISOString().slice(0, 10)).toBe("2041-06-03");

    const billId = new ObjectId();
    f.memory.seed("bills", [
      { _id: billId, countryId: "TER", title: "Challenged Act", status: "signed" },
    ]);
    const filed = await fileTerenaConstitutionalCase(f.db, {
      title: "Challenged Act review",
      kind: "constitutional_review",
      ground: "manifest",
      challengedType: "bill",
      challengedId: billId.toHexString(),
      filedBy: "citizen petition",
      question: "Does the Act violate the Constitution?",
      turn: vacancyTurn + 3,
      date: "2029-06-04",
      now: f.now,
    });
    expect(filed.ok).toBe(true);
    if (!filed.ok) return;
    const currentCourt = await electedOfficialsCollection(f.db)
      .find({ countryId: "TER", officeType: "constitutional_court_justice", seatsHeld: 1 })
      .toArray();
    const voters = currentCourt.slice(0, 5);
    for (const [index, justice] of voters.entries()) {
      const voted = await castTerenaJusticeCaseVote(f.db, {
        caseId: filed.legalCase.id,
        justiceIdentity: `npp:${justice.nppId!.toHexString()}`,
        vote: index < 3 ? "strike" : "uphold",
        turn: vacancyTurn + 3,
        now: f.now,
      });
      expect(voted.ok).toBe(true);
    }
    const decided = await decideTerenaConstitutionalCase(f.db, {
      caseId: filed.legalCase.id,
      turn: vacancyTurn + 4,
      date: "2029-06-05",
      now: f.now,
    });
    expect(decided.ok).toBe(true);
    if (decided.ok) {
      expect(decided.outcome).toMatchObject({
        decision: "strike",
        binding: true,
        invalidatesChallengedAct: true,
      });
      expect(decided.legalCase.status).toBe("decided");
    }
    expect(
      (await f.db.collection("bills").findOne({ _id: billId }))?.terenaConstitutionalRuling
    ).toMatchObject({
      decision: "strike",
      binding: true,
      invalidatedEnactedBill: true,
      stoppedPendingBill: false,
    });
  });

  it("stops a pending bill natively when the Court strikes it", async () => {
    const f = fixture();
    await ensureTerenaConstitutionalCourt(f.db, f.now);
    const billId = new ObjectId();
    f.memory.seed("bills", [
      { _id: billId, countryId: "TER", title: "Pending Act", status: "active" },
    ]);
    const filed = await fileTerenaConstitutionalCase(f.db, {
      title: "Pending Act review",
      kind: "constitutional_review",
      ground: "manifest",
      challengedType: "bill",
      challengedId: billId.toHexString(),
      filedBy: "citizen petition",
      question: "Does the pending Act violate the Constitution?",
      turn: 5,
      date: "2029-06-04",
      now: f.now,
    });
    expect(filed.ok).toBe(true);
    if (!filed.ok) return;
    const currentCourt = await electedOfficialsCollection(f.db)
      .find({ countryId: "TER", officeType: "constitutional_court_justice", seatsHeld: 1 })
      .toArray();
    for (const [index, justice] of currentCourt.slice(0, 5).entries()) {
      expect(
        (
          await castTerenaJusticeCaseVote(f.db, {
            caseId: filed.legalCase.id,
            justiceIdentity: `npp:${justice.nppId!.toHexString()}`,
            vote: index < 3 ? "strike" : "uphold",
            turn: 5,
            now: f.now,
          })
        ).ok
      ).toBe(true);
    }
    const decided = await decideTerenaConstitutionalCase(f.db, {
      caseId: filed.legalCase.id,
      turn: 6,
      date: "2029-06-05",
      now: f.now,
    });
    expect(decided.ok).toBe(true);
    const bill = await f.db.collection("bills").findOne({ _id: billId });
    expect(bill?.status).toBe("failed");
    expect(bill?.terenaConstitutionalRuling).toMatchObject({
      decision: "strike",
      binding: true,
      stoppedPendingBill: true,
      billStatusAtRuling: "active",
    });
  });
});
