import type { Db, ObjectId } from "mongodb";
import { TURNS_PER_YEAR } from "@/lib/constants/calendar";
import { capitalActionLogsCollection } from "@/lib/db/repositories/capitalActionLogs";
import {
  observedPoliticalAgreement,
  rememberInterpersonalEvent,
  type InterpersonalCommitment,
  type PoliticalObservation,
} from "@/lib/influence/rules/interpersonal";

/** This owned view reads actual paid action receipts; it does not create interpersonal authority. */
export async function loadInterpersonalContext(
  db: Db,
  input: {
    characterId: ObjectId;
    nppId: ObjectId;
    turn: number;
    observations: readonly PoliticalObservation[];
    scores?: { trust: number | null; affinity: number | null };
    commitments?: readonly InterpersonalCommitment[];
  }
) {
  const receipts = await capitalActionLogsCollection(db)
    .find(
      {
        characterId: input.characterId,
        nppId: input.nppId,
        turn: { $gte: Math.max(1, input.turn - TURNS_PER_YEAR + 1), $lte: input.turn },
      },
      { projection: { characterId: 1, nppId: 1, turn: 1, action: 1, effectSummary: 1 } }
    )
    .sort({ turn: -1, _id: -1 })
    .limit(12)
    .toArray();
  let memories: import("@/lib/influence/rules/interpersonal").InterpersonalMemory[] = [];
  for (const receipt of [...receipts].reverse()) {
    const event = {
      ownerCharacterId: receipt.characterId.toHexString(),
      nppId: receipt.nppId.toHexString(),
      receiptId: receipt._id.toHexString(),
      turn: receipt.turn,
      expiresAfterTurn: receipt.turn + TURNS_PER_YEAR - 1,
      kind: "interaction" as const,
    };
    memories = rememberInterpersonalEvent({
      ownerCharacterId: input.characterId.toHexString(),
      nppId: input.nppId.toHexString(),
      turn: receipt.turn,
      memoryLimit: 12,
      memories,
      event,
      alreadyApplied: false,
    }).memories;
  }
  for (const commitment of input.commitments ?? []) {
    if (
      (commitment.status !== "fulfilled" && commitment.status !== "breached") ||
      !commitment.resolvedTurn
    )
      continue;
    const event = {
      ownerCharacterId: input.characterId.toHexString(),
      nppId: input.nppId.toHexString(),
      receiptId: `commitment:${commitment.id}`,
      turn: commitment.resolvedTurn,
      expiresAfterTurn: commitment.resolvedTurn + TURNS_PER_YEAR - 1,
      kind:
        commitment.status === "fulfilled"
          ? ("commitment_fulfilled" as const)
          : ("commitment_breached" as const),
    };
    memories = rememberInterpersonalEvent({
      ownerCharacterId: input.characterId.toHexString(),
      nppId: input.nppId.toHexString(),
      turn: event.turn,
      memoryLimit: 12,
      memories,
      event,
      alreadyApplied: false,
    }).memories;
  }
  const retained = new Set(memories.map((memory) => memory.receiptId));
  const score = (value: number | null | undefined) =>
    typeof value === "number" && Number.isFinite(value) && value >= -100 && value <= 100
      ? value
      : null;
  return {
    politicalAgreement: observedPoliticalAgreement(input.observations),
    trust: score(input.scores?.trust),
    affinity: score(input.scores?.affinity),
    recentInteractions: receipts
      .filter((receipt) => retained.has(receipt._id.toHexString()))
      .map((receipt) => ({
        receiptId: receipt._id.toHexString(),
        turn: receipt.turn,
        action: receipt.action,
        summary: receipt.effectSummary,
      })),
    commitments: (input.commitments ?? []).slice(-12),
  };
}
