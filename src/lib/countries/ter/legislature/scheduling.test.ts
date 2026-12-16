import { describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import type { Bill } from "@/lib/db/types/legislation";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { scheduleTerenaBill, scheduleTerenaNpcBusiness } from "./scheduling";
import { isTerenaAgendaBill } from "../rules/legislativeAgenda";

vi.mock("@/lib/turn/billLifecycle/lifecycleHelpers", () => ({ notifyBillsVoteOpen: vi.fn() }));

function fixture() {
  const { db, memory } = createTransactionalMemoryDb();
  const speaker = new ObjectId();
  const bill = {
    _id: new ObjectId(),
    countryId: "TER",
    status: "proposed",
    originChamber: "terAssembly",
    currentChamber: "terAssembly",
    floorLeadershipGate: true,
    votes: {},
    votesFor: 0,
    votesAgainst: 0,
    votesAbstain: 0,
  } as Bill;
  memory.seed("bills", [{ ...bill }]);
  memory.seed("electedOfficials", [
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "speaker",
      characterId: null,
      nppId: speaker,
      isNPP: true,
      seatsHeld: 0,
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      characterId: null,
      nppId: speaker,
      isNPP: true,
      seatsHeld: 1,
    },
  ]);
  const input = {
    billId: bill._id,
    actorId: speaker,
    actorKind: "npp" as const,
    now: new Date("2026-12-16T12:00:00Z"),
    turn: 5,
  };
  return { db, bill, speaker, input };
}

describe("Terena native Speaker scheduling", () => {
  it("opens exactly one vote with native deadlines and preserves opening on replay", async () => {
    const { db, bill, input } = fixture();
    expect((await scheduleTerenaBill(db, input)).status).toBe(200);
    const opened = await db.collection("bills").findOne({ _id: bill._id });
    expect(opened).toMatchObject({
      status: "active",
      votingEndsOnTurn: 29,
      votingStartedAt: input.now,
      votingEndsAt: new Date("2026-12-17T12:00:00Z"),
    });
    expect((await scheduleTerenaBill(db, { ...input, turn: 10 })).status).toBe(409);
    expect(await db.collection("bills").findOne({ _id: bill._id })).toEqual(opened);
  });
  it("rejects a former Speaker and a Speaker without an Assembly mandate", async () => {
    const { db, input, speaker } = fixture();
    expect((await scheduleTerenaBill(db, { ...input, actorId: new ObjectId() })).status).toBe(403);
    await db
      .collection("electedOfficials")
      .updateOne({ officeType: "terAssembly", nppId: speaker }, { $set: { seatsHeld: 0 } });
    expect((await scheduleTerenaBill(db, input)).status).toBe(403);
    expect((await db.collection("bills").findOne({ _id: input.billId }))?.status).toBe("proposed");
  });
  it("only autonomous NPC Speakers open the native pending docket", async () => {
    const { db, input } = fixture();
    await scheduleTerenaNpcBusiness(db, input.now, input.turn);
    expect((await db.collection("bills").findOne({ _id: input.billId }))?.status).toBe("active");
  });
  it("does not confer Terena scheduling authority on foreign or terminal bills", () => {
    const { bill } = fixture();
    expect(isTerenaAgendaBill(bill)).toBe(true);
    for (const change of [
      { countryId: "US" },
      { status: "signed" },
      { currentChamber: "house" },
      { originChamber: "house" },
      { floorLeadershipGate: false },
    ])
      expect(isTerenaAgendaBill({ ...bill, ...change })).toBe(false);
  });
});
