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
  withdrawInterpersonalCommitment,
  type InterpersonalCommitment,
  type InterpersonalCommitmentKind,
} from "@/lib/influence/rules/interpersonal";
import { createNotifications, type NotificationInput } from "@/lib/notifications";

const REQUIREMENTS: Record<InterpersonalCommitmentKind, { trust: number; affinity: number }> = {
  meeting_followup: { trust: 1, affinity: 0 },
  policy_consultation: { trust: 5, affinity: 2 },
  campaign_support: { trust: 4, affinity: 1 },
  constituency_service: { trust: 2, affinity: 1 },
  leadership_support: { trust: 6, affinity: 2 },
  legislative_support: { trust: 5, affinity: 2 },
  party_organizing: { trust: 3, affinity: 1 },
  constituency_activity: { trust: 2, affinity: 1 },
};

/** Each promise has its own native fulfillment receipt requirement. */
const FULFILLMENT_ACTIONS: Record<
  InterpersonalCommitmentKind,
  readonly ("private_meeting" | "request_endorsement")[]
> = {
  meeting_followup: ["private_meeting", "request_endorsement"],
  policy_consultation: ["private_meeting"],
  campaign_support: ["request_endorsement"],
  constituency_service: ["private_meeting"],
  leadership_support: ["request_endorsement", "private_meeting"],
  legislative_support: ["request_endorsement", "private_meeting"],
  party_organizing: ["request_endorsement", "private_meeting"],
  constituency_activity: ["private_meeting"],
};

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
      initiatedBy: "player",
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

/** The player accepts or refuses a proactive NPC offer through the same relationship custody. */
export async function respondNppCommitment(
  db: Db,
  input: {
    characterId: ObjectId;
    nppId: ObjectId;
    commitmentId: string;
    accept: boolean;
    now?: Date;
  }
) {
  return withSessionDb(db, async (tx) => {
    const key = relationshipKey(input.characterId, input.nppId);
    const [relationship, game] = await Promise.all([
      nppRelationshipsCollection(tx).findOne({ _id: key }),
      gameStateCollection(tx).findOne({ _id: "current" }, { projection: { currentTurn: 1 } }),
    ]);
    if (!relationship)
      return { ok: false as const, status: 400, error: "No relationship exists yet" };
    const responded = respondInterpersonalCommitment({
      commitments: relationship.commitments ?? [],
      id: input.commitmentId,
      ownerCharacterId: input.characterId.toHexString(),
      nppId: input.nppId.toHexString(),
      accept: input.accept,
      turn: game?.currentTurn ?? 1,
    });
    if (!responded.ok) return { ok: false as const, status: 400, error: responded.error };
    const refusalPenalty = !input.accept && responded.commitment.initiatedBy === "npp" ? -1 : 0;
    await nppRelationshipsCollection(tx).updateOne(
      { _id: key },
      {
        $set: {
          commitments: responded.commitments,
          ...(refusalPenalty
            ? {
                trustScore: clamp((relationship.trustScore ?? 0) + refusalPenalty),
                affinityScore: clamp((relationship.affinityScore ?? 0) + refusalPenalty),
              }
            : {}),
          updatedAt: input.now ?? new Date(),
        },
      }
    );
    return {
      ok: true as const,
      commitment: responded.commitment,
      commitments: responded.commitments,
    };
  });
}

/** Withdrawing an open or accepted commitment ends the obligation without a fulfillment claim. */
export async function withdrawNppCommitment(
  db: Db,
  input: {
    characterId: ObjectId;
    nppId: ObjectId;
    commitmentId: string;
    now?: Date;
  }
) {
  return withSessionDb(db, async (tx) => {
    const key = relationshipKey(input.characterId, input.nppId);
    const [relationship, game] = await Promise.all([
      nppRelationshipsCollection(tx).findOne({ _id: key }),
      gameStateCollection(tx).findOne({ _id: "current" }, { projection: { currentTurn: 1 } }),
    ]);
    if (!relationship)
      return { ok: false as const, status: 400, error: "No relationship exists yet" };
    const withdrawn = withdrawInterpersonalCommitment({
      commitments: relationship.commitments ?? [],
      id: input.commitmentId,
      ownerCharacterId: input.characterId.toHexString(),
      nppId: input.nppId.toHexString(),
      turn: game?.currentTurn ?? 1,
    });
    if (!withdrawn.ok) return { ok: false as const, status: 400, error: withdrawn.error };
    await nppRelationshipsCollection(tx).updateOne(
      { _id: key },
      { $set: { commitments: withdrawn.commitments, updatedAt: input.now ?? new Date() } }
    );
    return {
      ok: true as const,
      commitment: withdrawn.commitment,
      commitments: withdrawn.commitments,
    };
  });
}

/** Fulfillment requires a kind-specific native receipt; accepted overdue commitments breach. */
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
        { projection: { _id: 1, countryId: 1, userId: 1 } }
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
          action: { $in: [...FULFILLMENT_ACTIONS[row.kind]] },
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
    let proactiveOffer: InterpersonalCommitment | null = null;
    const hasActive = commitments.some(
      (item) => item.status === "offered" || item.status === "accepted"
    );
    const trustBefore = clamp((relationship.trustScore ?? 0) + trustDelta);
    const affinityBefore = clamp((relationship.affinityScore ?? 0) + affinityDelta);
    if (
      !hasActive &&
      relationship.totalAttempts >= 1 &&
      commitments.length < 24 &&
      trustBefore >= REQUIREMENTS.constituency_service.trust &&
      affinityBefore >= REQUIREMENTS.constituency_service.affinity
    ) {
      const office = npp.currentOffice?.type ?? "";
      const kind: InterpersonalCommitmentKind = office.includes("Assembly")
        ? "campaign_support"
        : office.includes("president") || office.includes("minister")
          ? "policy_consultation"
          : "constituency_service";
      const offered = offerInterpersonalCommitment({
        commitments,
        id: new ObjectId().toHexString(),
        ownerCharacterId: input.characterId.toHexString(),
        nppId: input.nppId.toHexString(),
        kind,
        terms:
          kind === "campaign_support"
            ? "Offer a concrete endorsement decision after the next campaign step."
            : kind === "policy_consultation"
              ? "Review a policy proposal together before the next sitting."
              : "Follow through on a resident request in the home province.",
        turn,
        dueTurn: turn + 6,
        initiatedBy: "npp",
      });
      if (offered.ok) {
        commitments = offered.commitments;
        proactiveOffer = offered.commitment;
      }
    }
    if (outcomes.length === 0 && !proactiveOffer) {
      return {
        ok: true as const,
        commitments,
        outcomes,
        trust: relationship.trustScore ?? null,
        affinity: relationship.affinityScore ?? null,
      };
    }
    const trust = trustBefore;
    const affinity = affinityBefore;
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
    const inputs: NotificationInput[] = [];
    if (character.userId) {
      for (const outcome of outcomes) {
        inputs.push({
          userId: character.userId,
          type: "system",
          title:
            outcome.status === "fulfilled"
              ? `Agreement with ${npp.name} fulfilled`
              : `Agreement with ${npp.name} missed`,
          message:
            outcome.status === "fulfilled"
              ? `${npp.name} confirmed that the commitment was met.`
              : `${npp.name} recorded the commitment as breached after the due turn.`,
          metadata: {
            nppId: input.nppId.toString(),
            commitmentId: outcome.id,
            recipientCharacterId: input.characterId.toString(),
          },
        });
      }
      if (proactiveOffer) {
        inputs.push({
          userId: character.userId,
          type: "system",
          title: `${npp.name} proposed a political agreement`,
          message: `${npp.name} offered terms: ${proactiveOffer.terms}`,
          metadata: {
            nppId: input.nppId.toString(),
            commitmentId: proactiveOffer.id,
            kind: proactiveOffer.kind,
            recipientCharacterId: input.characterId.toString(),
          },
        });
      }
    }
    if (inputs.length > 0) await createNotifications(inputs, tx);
    return {
      ok: true as const,
      commitments,
      outcomes,
      trust,
      affinity,
      ...(proactiveOffer ? { proactiveOffer } : {}),
    };
  });
}
