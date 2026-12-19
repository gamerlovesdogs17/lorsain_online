import { describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { applyNppDirectAction } from "./directAction";
import { getNppDirectActionView } from "../queries/directAction";

vi.mock("@/lib/currency/featureFlag", () => ({ isForexEnabled: async () => false }));

describe("native paid interaction history", () => {
  it("reads back a paid meeting, rolls back both action and receipt, and refuses exhausted actions", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    const characterId = new ObjectId(),
      nppId = new ObjectId();
    memory.seed("characters", [
      {
        _id: characterId,
        countryId: "TER",
        actions: 3,
        funds: 0,
        policies: { economic: -2, social: 0 },
      },
    ]);
    memory.seed("npps", [
      {
        _id: nppId,
        countryId: "TER",
        name: "Native politician",
        retiredAt: null,
        favorability: 50,
        politicalInfluence: 10,
        policies: { economic: -2, social: 2 },
      },
    ]);
    memory.seed("gameState", [{ _id: "current", currentTurn: 5 }]);
    const input = { characterId, nppId, action: "private_meeting" as const };
    await expect(
      withSessionDb(db, async (tx) => {
        const result = await applyNppDirectAction(tx, input);
        expect(result).toHaveProperty("success", true);
        throw new Error("interaction rollback");
      })
    ).rejects.toThrow("interaction rollback");
    expect((await db.collection("characters").findOne({ _id: characterId }))?.actions).toBe(3);
    expect(await db.collection("capitalActionLogs").countDocuments()).toBe(0);
    expect(await applyNppDirectAction(db, input)).toMatchObject({
      success: true,
      actions: { current: 0, spent: 3 },
      relationship: { before: 0, after: 5 },
    });
    const view = await getNppDirectActionView(db, { characterId, nppId });
    expect(view).toHaveProperty("interpersonal.politicalAgreement.agreement", 0.9);
    expect(view).toHaveProperty("interpersonal.trust", 3);
    expect(view).toHaveProperty("interpersonal.affinity", 3);
    expect(view).toHaveProperty("interpersonal.recentInteractions.0.action", "private_meeting");
    expect(view).toHaveProperty("interpersonal.recentInteractions.0.turn", 5);
    expect(await applyNppDirectAction(db, input)).toHaveProperty("error");
    expect(await db.collection("capitalActionLogs").countDocuments()).toBe(1);
    expect(await getNppDirectActionView(db, { characterId, nppId })).toEqual(view);
  });
});
