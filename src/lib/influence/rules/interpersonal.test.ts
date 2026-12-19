import { describe, expect, it } from "vitest";
import {
  observedPoliticalAgreement,
  rememberInterpersonalEvent,
  updateInterpersonalScores,
  type InterpersonalMemory,
} from "./interpersonal";

describe("native interpersonal observations", () => {
  it("preserves uncertainty and distinguishes agreement from ideological distance", () => {
    expect(observedPoliticalAgreement([{ player: null, npc: 0, weight: 1 }])).toEqual({
      agreement: null,
      observedShare: 0,
    });
    expect(
      observedPoliticalAgreement([
        { player: -5, npc: -5, weight: 1 },
        { player: null, npc: 5, weight: 1 },
      ])
    ).toEqual({ agreement: 1, observedShare: 0.5 });
    expect(observedPoliticalAgreement([{ player: -5, npc: 5, weight: 1 }]).agreement).toBe(0);
  });
  it("derives bounded private trust and affinity with slow decay", () => {
    expect(
      updateInterpersonalScores({
        action: "private_meeting",
        relationshipDelta: 5,
        currentTrust: null,
        currentAffinity: null,
        turn: 5,
        lastTurn: null,
      })
    ).toEqual({ trust: 3, affinity: 3 });
    expect(
      updateInterpersonalScores({
        action: "private_meeting",
        relationshipDelta: -5,
        currentTrust: 100,
        currentAffinity: 100,
        turn: 65,
        lastTurn: 5,
      })
    ).toEqual({ trust: 92, affinity: 92 });
    expect(
      updateInterpersonalScores({
        action: "reduce_influence",
        relationshipDelta: -10,
        currentTrust: -98,
        currentAffinity: -98,
        turn: 6,
        lastTurn: 5,
      })
    ).toEqual({ trust: -100, affinity: -100 });
  });
  it("bounds and expires owned memories while retaining authoritative replay refusal", () => {
    const event: InterpersonalMemory = {
      ownerCharacterId: "player",
      nppId: "npc",
      receiptId: "new",
      turn: 5,
      expiresAfterTurn: 9,
      kind: "interaction",
    };
    const input = {
      ownerCharacterId: "player",
      nppId: "npc",
      turn: 5,
      memoryLimit: 1,
      memories: [{ ...event, receiptId: "old", turn: 1, expiresAfterTurn: 4 }],
      event,
      alreadyApplied: false,
    };
    const result = rememberInterpersonalEvent(input);
    expect(result).toEqual({ applied: true, memories: [event] });
    expect(rememberInterpersonalEvent({ ...input, memories: result.memories }).applied).toBe(false);
    expect(
      rememberInterpersonalEvent({ ...input, memories: [], alreadyApplied: true }).applied
    ).toBe(false);
    expect(() => rememberInterpersonalEvent({ ...input, ownerCharacterId: "different" })).toThrow(
      "ownership"
    );
    expect(input.memories[0]!.receiptId).toBe("old");
  });
});
