import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { offerNppCommitment, resolveNppCommitments } from "./interpersonalCommitments";
import { loadInterpersonalContext } from "../queries/interpersonal";

function fixture() {
  const { db, memory } = createTransactionalMemoryDb();
  const characterId = new ObjectId();
  const nppId = new ObjectId();
  const key = `${characterId.toString()}_${nppId.toString()}`;
  memory.seed("characters", [{ _id: characterId, countryId: "TER" }]);
  memory.seed("npps", [{ _id: nppId, countryId: "TER", retiredAt: null }]);
  memory.seed("gameState", [{ _id: "current", currentTurn: 5 }]);
  memory.seed("nppRelationships", [
    {
      _id: key,
      characterId,
      nppId,
      relationshipScore: 20,
      trustScore: 6,
      affinityScore: 3,
      totalAttempts: 1,
      successfulAttempts: 1,
      lastAttemptTurn: 4,
      createdAt: new Date("2028-01-01T00:00:00Z"),
      updatedAt: new Date("2028-01-01T00:00:00Z"),
    },
  ]);
  memory.seed("capitalActionLogs", [
    {
      _id: new ObjectId(),
      characterId,
      nppId,
      action: "private_meeting",
      turn: 4,
      effectSummary: "Initial paid meeting",
      createdAt: new Date("2028-01-01T00:00:00Z"),
    },
  ]);
  return { db, memory, characterId, nppId, key };
}

describe("native NPC commitments", () => {
  it("records offer, acceptance, paid follow-up fulfillment, breach and refusal", async () => {
    const { db, memory, characterId, nppId, key } = fixture();
    const accepted = await offerNppCommitment(db, {
      characterId,
      nppId,
      kind: "policy_consultation",
      terms: "Discuss the budget before the next Assembly sitting.",
    });
    expect(accepted).toMatchObject({ ok: true, decision: "accepted" });
    if (!accepted.ok) return;
    expect(accepted.commitment).toMatchObject({ status: "accepted", dueTurn: 11 });
    expect(
      (
        await resolveNppCommitments(db, {
          characterId,
          nppId,
        })
      ).ok
    ).toBe(true);
    memory.collection("gameState").docs[0]!.currentTurn = 7;
    memory.seed("capitalActionLogs", [
      {
        _id: new ObjectId(),
        characterId,
        nppId,
        action: "private_meeting",
        turn: 7,
        effectSummary: "Paid follow-up meeting",
        createdAt: new Date("2028-01-03T00:00:00Z"),
      },
    ]);
    const fulfilled = await resolveNppCommitments(db, { characterId, nppId });
    expect(fulfilled).toMatchObject({
      ok: true,
      outcomes: [{ id: accepted.commitment.id, status: "fulfilled" }],
      trust: 8,
      affinity: 4,
    });
    const relationship = memory.collection("nppRelationships").docs[0]!;
    const context = await loadInterpersonalContext(db, {
      characterId,
      nppId,
      turn: 7,
      observations: [],
      commitments: relationship.commitments as never,
    });
    expect(context.recentInteractions.some((row) => row.action === "private_meeting")).toBe(true);
    expect(
      (context.commitments as Array<{ status: string; id: string }>).some(
        (row) => row.id === accepted.commitment.id && row.status === "fulfilled"
      )
    ).toBe(true);

    memory.collection("gameState").docs[0]!.currentTurn = 8;
    const second = await offerNppCommitment(db, {
      characterId,
      nppId,
      kind: "meeting_followup",
      terms: "Meet again after the policy consultation.",
    });
    expect(second).toMatchObject({ ok: true, decision: "accepted" });
    if (!second.ok) return;
    memory.collection("gameState").docs[0]!.currentTurn = 15;
    const breached = await resolveNppCommitments(db, { characterId, nppId });
    expect(breached).toMatchObject({
      ok: true,
      outcomes: [{ id: second.commitment.id, status: "breached" }],
      trust: 4,
      affinity: 1,
    });

    memory.collection("gameState").docs[0]!.currentTurn = 16;
    const refused = await offerNppCommitment(db, {
      characterId,
      nppId,
      kind: "policy_consultation",
      terms: "Request another policy consultation.",
    });
    expect(refused).toMatchObject({ ok: true, decision: "refused" });
    if (!refused.ok) return;
    expect(refused.commitment.status).toBe("refused");
    const stored = memory.collection("nppRelationships").docs.find((doc) => doc._id === key)!;
    expect(stored.trustScore).toBe(4);
    expect(stored.affinityScore).toBe(1);
  });

  it("requires an existing paid relationship and rolls back on failure", async () => {
    const { db, memory, characterId, nppId } = fixture();
    const key = `${characterId.toString()}_${nppId.toString()}`;
    await expect(
      withSessionDb(db, async (tx) => {
        await offerNppCommitment(tx, {
          characterId,
          nppId,
          kind: "meeting_followup",
          terms: "Rollback test",
        });
        throw new Error("rollback commitment");
      })
    ).rejects.toThrow("rollback commitment");
    expect(memory.collection("nppRelationships").docs[0]!.commitments).toBeUndefined();

    memory.collection("nppRelationships").docs.splice(0);
    const missing = await offerNppCommitment(db, {
      characterId,
      nppId,
      kind: "meeting_followup",
      terms: "No relationship yet",
    });
    expect(missing).toMatchObject({ ok: false, status: 400 });
    expect(key).toContain(characterId.toString());
  });
});
