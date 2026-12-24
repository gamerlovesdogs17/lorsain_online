import type { AnyBulkWriteOperation, Db, Document } from "mongodb";
import { terenaAssemblyCommitteesCollection } from "@/lib/db/repositories/terenaAssemblyCommittees";
import { TERENA_COMMITTEE_IDS } from "@/lib/countries/ter/legislature/committees/rules";
import {
  chooseNpcAmendmentConcern,
  proposeNpcCommitteeAmendment,
} from "@/lib/countries/ter/rules/npcPoliticalStrategy";
import { finite } from "./npcHostUtils";

interface TerenaCommitteeRecord extends Document {
  _id: string;
  name?: unknown;
  members?: unknown;
  reviews?: unknown;
  updatedAt?: Date;
}

export interface NpcCommitteeAmendmentInput {
  now: Date;
  currentTurn: number;
  maxReviews?: number;
}

export interface NpcCommitteeAmendmentResult {
  scanned: number;
  amended: number;
  skipped: number;
}

/**
 * Fill the amendment text left open by an NPC committee review that
 * recommended an amendment. Human reviews are identified by member record and
 * never changed; recommendations stay advisory.
 */
export async function processNpcCommitteeAmendments(
  db: Db,
  input: NpcCommitteeAmendmentInput
): Promise<NpcCommitteeAmendmentResult> {
  const result: NpcCommitteeAmendmentResult = { scanned: 0, amended: 0, skipped: 0 };
  if (!Number.isFinite(input.now.getTime()) || !Number.isSafeInteger(input.currentTurn)) {
    return result;
  }
  const docs = await terenaAssemblyCommitteesCollection<TerenaCommitteeRecord>(db)
    .find({ _id: { $in: [...TERENA_COMMITTEE_IDS] } } as never, {
      projection: { _id: 1, name: 1, members: 1, reviews: 1, updatedAt: 1 },
    })
    .toArray();
  if (docs.length === 0) return result;
  const maxReviews = Math.max(1, Math.min(Math.floor(finite(input.maxReviews, 4)), 12));
  let remaining = maxReviews;
  const ops: AnyBulkWriteOperation<TerenaCommitteeRecord>[] = [];
  let pendingSkipped = 0;

  for (const doc of docs) {
    if (remaining <= 0) break;
    const members = Array.isArray(doc.members)
      ? (doc.members as Array<{
          memberId?: unknown;
          isNPP?: unknown;
          party?: unknown;
          partyName?: unknown;
        }>)
      : [];
    const reviews = Array.isArray(doc.reviews)
      ? (doc.reviews as Array<{
          billId?: unknown;
          billTitle?: unknown;
          memberId?: unknown;
          recommendation?: unknown;
          amendment?: unknown;
        }>)
      : [];
    if (reviews.length === 0) continue;
    let added = 0;
    const nextReviews = reviews.map((review) => {
      if (remaining <= 0 || !review || typeof review !== "object") return review;
      result.scanned++;
      if (review.recommendation !== "recommend_amend" || review.amendment) return review;
      const member = members.find((row) => String(row.memberId) === String(review.memberId));
      if (!member || member.isNPP !== true) {
        result.skipped++;
        return review;
      }
      const title = String(doc.name ?? "Assembly committee");
      const billTitle = String(review.billTitle ?? "this bill");
      const amendment = proposeNpcCommitteeAmendment({
        billTitle,
        committeeName: title,
        partyName: String(member.partyName ?? member.party ?? "Assembly member"),
        concern: chooseNpcAmendmentConcern(title, billTitle),
      });
      added++;
      remaining--;
      return { ...review, amendment };
    });
    if (added === 0) continue;
    pendingSkipped += added;
    ops.push({
      updateOne: {
        filter: {
          _id: doc._id,
          ...(doc.updatedAt instanceof Date ? { updatedAt: doc.updatedAt } : {}),
        },
        update: { $set: { reviews: nextReviews, updatedAt: input.now } },
      },
    });
  }
  if (ops.length > 0) {
    const writeResult = await terenaAssemblyCommitteesCollection<TerenaCommitteeRecord>(
      db
    ).bulkWrite(ops, { ordered: false });
    result.amended += writeResult.matchedCount;
    result.skipped += pendingSkipped - writeResult.matchedCount;
  }
  return result;
}
