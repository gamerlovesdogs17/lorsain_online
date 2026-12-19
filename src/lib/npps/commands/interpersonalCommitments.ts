import { ObjectId, type Db } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { isSameCountry } from "@/lib/api/sameCountry";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { nppRelationshipsCollection } from "@/lib/db/repositories/nppRelationships";
import { capitalActionLogsCollection } from "@/lib/db/repositories/capitalActionLogs";
import {
  advanceInterpersonalCommitments,
  offerInterpersonalCommitment,
  resolveInterpersonalCommitment,
  respondInterpersonalCommitment,
  type InterpersonalCommitment,
  type InterpersonalCommitmentKind,
} from "@/lib/influence/rules/interpersonal";

const REQUIREMENTS: Record<InterpersonalCommitmentKind, { trust: number; affinity: number }> = {
  meeting_followup: { trust: 1, affinity: 0 },
  policy_consultation: { trust: 5, affinity: 2 },
};

const FOLLOW_UP_ACTIONS = ["private_meeting", "request_endorsement"] as const;

function clamp(value: number) {
  return Math.max(-100, Math.min(100, value));
}

function relationshipKey(characterId: ObjectId, nppId: ObjectId) {
  return `${characterId.toString()}_${nppId.toString()}`;
}

export async function offerNppCommitment(
  db: Db,
  input: {
    characterId: ObjectId;
    nppId: ObjectId;
    kind: InterpersonalCommitmentKind;
    terms: string;
    now?: Date;
  }
) {
  return withSessionDb(db, async (tx) => {
    const now = input.now ?? new Date();
    const key = relationshipKey(input.characterId, input.nppId);
    const [npp, character, relationship, game] = await Promise.all([
      nppsCollection(tx).findOne({ _id: input.nppId }),
      charactersCollection(tx).findOne(
        { _id: input.characterId },
        { projection: { _id: 1, countryId: 1 } }
      ),
      nppRelationshipsCollection(tx).findOne({ _id: key }),
      gameStateCollection(tx).findOne({ _id: "current" }, { projection: { currentTurn: 1 } }),
    ]);
    if (!npp) return { ok: false as const, status: 404, error: "NPP not found" };
    if (!character) return { ok: false as const, status: 404, error: "Character not found" };
    if (!isSameCountry(character, npp))
      return {
        ok: false as const,
        status: 400,
        error: "You cannot interact with politicians from other countries",
      };
    if (npp.retiredAt)
      return { ok: false as const, status: 400, error: "This politician is no longer active" };
    if (!relationship || relationship.totalAttempts < 1)
      return {
        ok: false as const,
        status: 400,
        error: "Complete a paid interaction before offering a commitment",
      };
    const turn = game?.currentTurn ?? 1;
    const current = relationship.commitments ?? [];
    const advanced = advanceInterpersonalCommitments({
      commitments: current,
      ownerCharacterId: input.characterId.toHexString(),
      nppId: input.nppId.toHexString(),
      turn,
    });
    const trust = clamp((relationship.trustScore ?? 0) + advanced.scoreDelta.trust);
    const affinity = clamp((relationship.affinityScore ?? 0) + advanced.scoreDelta.affinity);
    const offered = offerInterpersonalCommitment({
      commitments: advanced.commitments,
      id: new ObjectId().toHexString(),
      ownerCharacterId: input.characterId.toHexString(),
      nppId: input.nppId.toHexString(),
      kind: input.kind,
      terms: input.terms,
      turn,
      dueTurn: turn + 6,
    });
    if (!offered.ok) return { ok: false as const, status: 400, error: offered.error };
    const requirement = REQUIREMENTS[input.kind];
    const accepted = trust >= requirement.trust && affinity >= requirement.affinity;
    const responded = respondInterpersonalCommitment({
      commitments: offered.commitments,
      id: offered.commitment.id,
      ownerCharacterId: input.characterId.toHexString(),
      nppId: input.nppId.toHexString(),
      accept: accepted,
      turn,
    });
    if (!responded.ok) return { ok: false as const, status: 400, error: responded.error };
    await nppRelationshipsCollection(tx).updateOne(
      { _id: key },
      {
        $set: {
          commitments: responded.commitments,
          trustScore: trust,
          affinityScore: affinity,
          updatedAt: now,
        },
      }
    );
    return {
      ok: true as const,
      decision: accepted ? ("accepted" as const) : ("refused" as const),
      commitment: responded.commitment,
      commitments: responded.commitments,
    };
  });
}

/** Fulfillment requires a native paid follow-up; accepted overdue commitments breach. */
export async function resolveNppCommitments(
  db: Db,
  input: { characterId: ObjectId; nppId: ObjectId; now?: Date }
) {
  return withSessionDb(db, async (tx) => {
    const now = input.now ?? new Date();
    const key = relationshipKey(input.characterId, input.nppId);
    const [npp, character, relationship, game] = await Promise.all([
      nppsCollection(tx).findOne({ _id: input.nppId }),
      charactersCollection(tx).findOne(
        { _id: input.characterId },
        { projection: { _id: 1, countryId: 1 } }
      ),
      nppRelationshipsCollection(tx).findOne({ _id: key }),
      gameStateCollection(tx).findOne({ _id: "current" }, { projection: { currentTurn: 1 } }),
    ]);
    if (!npp) return { ok: false as const, status: 404, error: "NPP not found" };
    if (!character) return { ok: false as const, status: 404, error: "Character not found" };
    if (!isSameCountry(character, npp))
      return {
        ok: false as const,
        status: 400,
        error: "You cannot interact with politicians from other countries",
      };
    if (!relationship)
      return { ok: false as const, status: 400, error: "No relationship exists yet" };
    const turn = game?.currentTurn ?? 1;
    let commitments: InterpersonalCommitment[] = relationship.commitments ?? [];
    let trustDelta = 0;
    let affinityDelta = 0;
    const outcomes: Array<{ id: string; status: "fulfilled" | "breached" }> = [];
    for (const row of commitments.filter((item) => item.status === "accepted")) {
      const receipt = await capitalActionLogsCollection(tx).findOne(
        {
          characterId: input.characterId,
          nppId: input.nppId,
          action: { $in: [...FOLLOW_UP_ACTIONS] },
          turn: { $gt: row.offeredTurn, $lte: Math.min(row.dueTurn, turn) },
        },
        { sort: { turn: 1 } }
      );
      if (!receipt && turn <= row.dueTurn) continue;
      const resolved = resolveInterpersonalCommitment({
        commitments,
        id: row.id,
        ownerCharacterId: input.characterId.toHexString(),
        nppId: input.nppId.toHexString(),
        fulfilled: Boolean(receipt),
        turn: receipt ? receipt.turn : turn,
      });
      if (!resolved.ok) continue;
      commitments = resolved.commitments;
      trustDelta += resolved.scoreDelta.trust;
      affinityDelta += resolved.scoreDelta.affinity;
      outcomes.push({
        id: row.id,
        status: receipt ? "fulfilled" : "breached",
      });
    }
    if (outcomes.length === 0) {
      return {
        ok: true as const,
        commitments,
        outcomes,
        trust: relationship.trustScore ?? null,
        affinity: relationship.affinityScore ?? null,
      };
    }
    const trust = clamp((relationship.trustScore ?? 0) + trustDelta);
    const affinity = clamp((relationship.affinityScore ?? 0) + affinityDelta);
    await nppRelationshipsCollection(tx).updateOne(
      { _id: key },
      {
        $set: {
          commitments,
          trustScore: trust,
          affinityScore: affinity,
          updatedAt: now,
        },
      }
    );
    return { ok: true as const, commitments, outcomes, trust, affinity };
  });
}
