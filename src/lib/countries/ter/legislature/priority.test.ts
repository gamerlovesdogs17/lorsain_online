import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { designateTerenaPriority } from "./priority";
import { mayDesignateTerenaPriority } from "../rules/legislativeAgenda";

function fixture() {
  const { db, memory } = createTransactionalMemoryDb();
  const president = new ObjectId();
  memory.seed("gameState", [
    { _id: "current", preset: "2028-default", startingYear: 2028, currentTurn: 48 },
  ]);
  memory.seed("electedOfficials", [
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "president",
      characterId: null,
      nppId: president,
      isNPP: true,
    },
  ]);
  const bills = Array.from({ length: 5 }, () => ({
    _id: new ObjectId(),
    countryId: "TER",
    status: "proposed",
    floorLeadershipGate: true,
    originChamber: "terAssembly",
    currentChamber: "terAssembly",
  }));
  memory.seed("bills", bills);
  const input = {
    actorId: president,
    actorKind: "npp" as const,
    now: new Date("2026-12-16T13:00:00Z"),
  };
  return { db, president, bills, input };
}

describe("canonical annual presidential priority business", () => {
  it("counts terminal business and makes replay consume no additional slot", async () => {
    const { db, bills, input } = fixture();
    for (let i = 0; i < 3; i++)
      expect((await designateTerenaPriority(db, { ...input, billId: bills[i]._id })).status).toBe(
        200
      );
    await db
      .collection("bills")
      .updateOne({ _id: bills[0]._id }, { $set: { status: "withdrawn" } });
    expect((await designateTerenaPriority(db, { ...input, billId: bills[0]._id })).status).toBe(
      200
    );
    expect((await designateTerenaPriority(db, { ...input, billId: bills[3]._id })).status).toBe(
      409
    );
    expect(await db.collection("bills").countDocuments({ "terenaPriority.year": 2028 })).toBe(3);
    await gameStateCollection(db).updateOne({ _id: "current" }, { $set: { currentTurn: 49 } });
    expect((await designateTerenaPriority(db, { ...input, billId: bills[3]._id })).status).toBe(
      200
    );
    expect((await db.collection("bills").findOne({ _id: bills[3]._id }))?.terenaPriority.year).toBe(
      2029
    );
  });
  it("honors the native founding-calendar freeze and offset", async () => {
    const { db, bills, input } = fixture();
    await gameStateCollection(db).updateOne(
      { _id: "current" },
      { $set: { currentTurn: 97, preIteration: { active: true, startedTurn: 1 } } }
    );
    expect((await designateTerenaPriority(db, { ...input, billId: bills[0]._id })).status).toBe(
      200
    );
    expect((await db.collection("bills").findOne({ _id: bills[0]._id }))?.terenaPriority.year).toBe(
      2028
    );
    await gameStateCollection(db).updateOne(
      { _id: "current" },
      { $set: { preIteration: { active: false, startedTurn: 1 }, preIterationTurns: 49 } }
    );
    expect((await designateTerenaPriority(db, { ...input, billId: bills[1]._id })).status).toBe(
      200
    );
    expect((await db.collection("bills").findOne({ _id: bills[1]._id }))?.terenaPriority.year).toBe(
      2028
    );
  });
  it("rejects unauthorized actors, wrong worlds and ineligible business", async () => {
    const { db, bills, input } = fixture();
    expect(
      (
        await designateTerenaPriority(db, {
          ...input,
          billId: bills[0]._id,
          actorId: new ObjectId(),
        })
      ).status
    ).toBe(403);
    await db.collection("bills").updateOne({ _id: bills[0]._id }, { $set: { status: "active" } });
    expect((await designateTerenaPriority(db, { ...input, billId: bills[0]._id })).status).toBe(
      409
    );
    await gameStateCollection(db).updateOne(
      { _id: "current" },
      { $set: { preset: "2027-default" } }
    );
    expect((await designateTerenaPriority(db, { ...input, billId: bills[1]._id })).status).toBe(
      409
    );
    expect(await db.collection("bills").countDocuments({ terenaPriority: { $exists: true } })).toBe(
      0
    );
  });
  it("keeps the canonical limit strict", () => {
    expect([0, 1, 2, 3, -1, 0.5, NaN].map(mayDesignateTerenaPriority)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });
});
