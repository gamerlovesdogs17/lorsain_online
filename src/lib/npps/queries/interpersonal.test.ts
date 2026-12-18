import { describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { loadInterpersonalContext } from "./interpersonal";

describe("owned native interpersonal context", () => {
  it("bounds actual receipts and excludes another player's history, future and expired events", async () => {
    const db = createInMemoryDb();
    const characterId = new ObjectId(),
      nppId = new ObjectId();
    const row = (turn: number) => ({
      _id: new ObjectId(),
      characterId,
      nppId,
      turn,
      action: "private_meeting",
      effectSummary: "Held a private meeting",
    });
    db.seed("capitalActionLogs", [
      ...Array.from({ length: 15 }, (_, i) => row(30 + i)),
      { ...row(49), characterId: new ObjectId() },
      { ...row(49), nppId: new ObjectId() },
      row(1),
      row(51),
    ]);
    const input = {
      characterId,
      nppId,
      turn: 50,
      observations: [{ player: -2, npc: null, weight: 1 }],
    };
    const view = await loadInterpersonalContext(db as unknown as Db, input);
    expect(view.politicalAgreement).toEqual({ agreement: null, observedShare: 0 });
    expect(view.trust).toBeNull();
    expect(view.affinity).toBeNull();
    expect(view.recentInteractions).toHaveLength(12);
    expect(view.recentInteractions.map((event) => event.turn)).toEqual(
      Array.from({ length: 12 }, (_, i) => 44 - i)
    );
    expect(await loadInterpersonalContext(db as unknown as Db, input)).toEqual(view);
    expect(await db.collection("capitalActionLogs").countDocuments()).toBe(19);
  });
});
