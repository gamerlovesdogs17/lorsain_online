import { describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { createMockDb } from "@/lib/test-utils/mockDb";
import { TURN_LOCK_STALE_MS } from "@/lib/turn/processingLock";
import { rejectDuringTurn } from "./rejectDuringTurn";

describe("rejectDuringTurn", () => {
  it("returns a conflict for a live turn lock", async () => {
    const db = createMockDb();
    db.collection("gameState");
    db.collectionMocks.gameState.findOne.mockResolvedValue({
      _id: "current",
      isProcessing: true,
      processingHeartbeatAt: new Date(),
    });

    const response = await rejectDuringTurn(db as unknown as Db);

    expect(response?.status).toBe(409);
    expect(await response?.json()).toMatchObject({ code: "turn_processing" });
  });

  it("keeps a failed stock migration blocked even after its heartbeat is stale", async () => {
    const db = createMockDb();
    db.collection("gameState");
    db.collectionMocks.gameState.findOne.mockResolvedValue({
      _id: "current",
      isProcessing: false,
      processingKind: "stockTaxMigration",
      processingHeartbeatAt: new Date(0),
    });
    expect((await rejectDuringTurn(db as unknown as Db))?.status).toBe(409);
  });
  it("blocks a write while a reset admission claim holds the world", async () => {
    const db = createMockDb();
    db.collection("gameState");
    db.collectionMocks.gameState.findOne.mockResolvedValue({
      _id: "current",
      isProcessing: false,
      resetAdmissionId: "claim-1",
    });

    const response = await rejectDuringTurn(db as unknown as Db);

    expect(response?.status).toBe(409);
    expect(await response?.json()).toMatchObject({ code: "world_reset_in_progress" });
  });

  it("does not block on an abandoned stale lock", async () => {
    const db = createMockDb();
    db.collection("gameState");
    db.collectionMocks.gameState.findOne.mockResolvedValue({
      _id: "current",
      isProcessing: true,
      processingHeartbeatAt: new Date(Date.now() - TURN_LOCK_STALE_MS - 1),
    });

    await expect(rejectDuringTurn(db as unknown as Db)).resolves.toBeNull();
  });
});
