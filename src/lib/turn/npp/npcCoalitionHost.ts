import { ObjectId, type AnyBulkWriteOperation, type Db, type Document } from "mongodb";
import { billsCollection } from "@/lib/db/repositories/bills";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { terenaAssemblyCommitteesCollection } from "@/lib/db/repositories/terenaAssemblyCommittees";
import { TERENA_COMMITTEE_IDS } from "@/lib/countries/ter/legislature/committees/rules";
import { terenaDutyIsSuspended } from "@/lib/countries/ter/rules/actingDuties";
import {
  chooseNpcAmendmentConcern,
  planNpcCoSponsorship,
  proposeNpcCommitteeAmendment,
} from "@/lib/countries/ter/rules/npcPoliticalStrategy";

// The human co-sponsor command accepts only proposed or active bills.
const OPEN_BILL_STATUSES = ["proposed", "active"];
const NON_PARTY_IDS = new Set(["independent", "nonpartisan"]);

export interface NpcBillCoalitionInput {
  now: Date;
  currentTurn: number;
  maxBills?: number;
}

export interface NpcBillCoalitionResult {
  billsConsidered: number;
  coSponsorships: number;
  skipped: number;
}

function finite(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function toObjectId(value: unknown): ObjectId | null {
  return value instanceof ObjectId ? value : null;
}

function shortText(value: string, max: number): string {
  const trimmed = value.trim().replace(/\s+/g, " ");
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 3).trimEnd()}...`;
}

interface NpcParty {
  sequentialId: number;
  name: string;
  issuePositions: Record<string, number>;
  chairNppId: ObjectId | null;
}

function partyPlatform(party: Document | undefined): Record<string, number> {
  if (!party) return {};
  return party.issuePositions && typeof party.issuePositions === "object"
    ? (party.issuePositions as Record<string, number>)
    : {};
}

/**
 * Bounded NPC bargaining: a partner party whose platform is close to the
 * sponsor joins a live bill as a seated Assembly member co-sponsor and records
 * the committee amendment it asks for in return. Each bill gets at most one new
 * partner per turn, and an existing partner is never duplicated.
 */
export async function processNpcBillCoalitions(
  db: Db,
  input: NpcBillCoalitionInput
): Promise<NpcBillCoalitionResult> {
  const result: NpcBillCoalitionResult = {
    billsConsidered: 0,
    coSponsorships: 0,
    skipped: 0,
  };
  if (!Number.isFinite(input.now.getTime()) || !Number.isSafeInteger(input.currentTurn)) {
    return result;
  }
  const [officials, partiesRaw, nppsRaw] = await Promise.all([
    electedOfficialsCollection<Document>(db)
      .find(
        { countryId: "TER", officeType: "terAssembly" },
        { projection: { party: 1, seatsHeld: 1, nppId: 1, terenaDutySuspension: 1 } }
      )
      .toArray(),
    politicalPartiesCollection<Document>(db)
      .find(
        { countryId: "TER", isDefunct: { $ne: true } },
        { projection: { sequentialId: 1, name: 1, issuePositions: 1, chairNppId: 1 } }
      )
      .toArray(),
    nppsCollection<Document>(db)
      .find(
        { countryId: "TER", retiredAt: null },
        { projection: { name: 1, party: 1, sequentialId: 1 } }
      )
      .limit(1000)
      .toArray(),
  ]);
  const seatsByParty: Record<string, number> = {};
  const seatedNppIdsByParty = new Map<string, Set<string>>();
  let totalSeats = 0;
  for (const official of officials) {
    const party = typeof official.party === "string" ? official.party : "";
    const seats = Math.max(0, finite(official.seatsHeld, 1));
    totalSeats += seats;
    if (party) seatsByParty[party] = (seatsByParty[party] ?? 0) + seats;
    const nppId = toObjectId(official.nppId);
    if (!party || !nppId || seats <= 0) continue;
    if (
      terenaDutyIsSuspended({
        countryId: "TER",
        holderIdentity: `npp:${nppId.toHexString()}`,
        terenaDutySuspension: official.terenaDutySuspension as
          { receiptId: string; holderIdentity: string } | undefined,
      })
    )
      continue;
    const seated = seatedNppIdsByParty.get(party) ?? new Set<string>();
    seated.add(nppId.toHexString());
    seatedNppIdsByParty.set(party, seated);
  }
  if (totalSeats <= 0) return result;
  const parties = new Map<string, NpcParty>();
  for (const row of partiesRaw) {
    const id = String(row.sequentialId);
    parties.set(id, {
      sequentialId: Number(row.sequentialId),
      name: String(row.name ?? id),
      issuePositions: partyPlatform(row),
      chairNppId: toObjectId(row.chairNppId),
    });
  }
  const partyIds = Object.keys(seatsByParty).filter(
    (party) => !NON_PARTY_IDS.has(party) && seatsByParty[party]! > 0 && parties.has(party)
  );
  if (partyIds.length < 2) return result;

  const nppByParty = new Map<string, Document[]>();
  for (const npp of nppsRaw) {
    const party = typeof npp.party === "string" ? npp.party : "";
    if (!party) continue;
    const rows = nppByParty.get(party) ?? [];
    rows.push(npp);
    nppByParty.set(party, rows);
  }
  for (const rows of nppByParty.values()) {
    rows.sort(
      (a, b) =>
        finite(a.sequentialId, Number.MAX_SAFE_INTEGER) -
          finite(b.sequentialId, Number.MAX_SAFE_INTEGER) ||
        String(a._id).localeCompare(String(b._id))
    );
  }

  const maxBills = Math.max(1, Math.min(Math.floor(finite(input.maxBills, 8)), 25));
  const bills = await billsCollection<Document>(db)
    .find(
      { countryId: "TER", status: { $in: OPEN_BILL_STATUSES } },
      {
        projection: {
          _id: 1,
          title: 1,
          sponsorParty: 1,
          npcCoSponsors: 1,
          proposedAt: 1,
        },
      }
    )
    .sort({ proposedAt: -1, _id: 1 })
    .limit(maxBills)
    .toArray();
  if (bills.length === 0) return result;

  const ops: AnyBulkWriteOperation<Document>[] = [];
  for (const bill of bills) {
    result.billsConsidered++;
    const sponsorParty = typeof bill.sponsorParty === "string" ? bill.sponsorParty : "";
    if (!sponsorParty || NON_PARTY_IDS.has(sponsorParty) || !parties.has(sponsorParty)) {
      result.skipped++;
      continue;
    }
    const existingParties = Array.isArray(bill.npcCoSponsors)
      ? (bill.npcCoSponsors as Array<{ party?: unknown }>)
          .map((row) => (typeof row?.party === "string" ? row.party : ""))
          .filter(Boolean)
      : [];
    const sponsor = parties.get(sponsorParty)!;
    const sponsorHasMajority = (seatsByParty[sponsorParty] ?? 0) > totalSeats / 2;
    const ranked = partyIds
      .filter((party) => party !== sponsorParty)
      .map((party) => {
        const partner = parties.get(party)!;
        const plan = planNpcCoSponsorship({
          sponsorParty,
          partnerParty: party,
          sponsorPlatform: sponsor.issuePositions,
          partnerPlatform: partner.issuePositions,
          partnerSeats: seatsByParty[party] ?? 0,
          existingCoSponsorParties: existingParties,
          sponsorHasMajority,
        });
        return { party, partner, plan };
      })
      .filter((row) => row.plan.eligible)
      .sort((a, b) => b.plan.alignment - a.plan.alignment || a.party.localeCompare(b.party));
    const chosen = ranked[0];
    if (!chosen) {
      result.skipped++;
      continue;
    }
    const seatedIds = seatedNppIdsByParty.get(chosen.party);
    const seatedNpps = (nppByParty.get(chosen.party) ?? []).filter(
      (row) => row._id instanceof ObjectId && seatedIds?.has(row._id.toHexString())
    );
    const leaderNppId = chosen.partner.chairNppId;
    const leader =
      (leaderNppId && seatedNpps.find((row) => (row._id as ObjectId).equals(leaderNppId))) ||
      seatedNpps[0];
    if (!leader || !(leader._id instanceof ObjectId)) {
      result.skipped++;
      continue;
    }
    const billTitle = String(bill.title ?? "this bill");
    const concern = chooseNpcAmendmentConcern("Assembly committee", billTitle);
    const amendment = proposeNpcCommitteeAmendment({
      billTitle,
      committeeName: "relevant Assembly committee",
      partyName: chosen.partner.name,
      concern,
    });
    const update: Document = {
      $push: {
        npcCoSponsors: {
          nppId: leader._id,
          name: String(leader.name ?? "Assembly member"),
          party: chosen.party,
          partyName: chosen.partner.name,
          addedTurn: input.currentTurn,
          addedAt: input.now,
        },
        npcBargains: {
          party: chosen.party,
          partyName: chosen.partner.name,
          leaderNppId: leader._id,
          leaderName: String(leader.name ?? "Assembly member"),
          amendment: {
            title: shortText(amendment.title, 120),
            text: amendment.text,
          },
          status: "agreed",
          agreedTurn: input.currentTurn,
          agreedAt: input.now,
        },
      },
      $set: { updatedAt: input.now },
    };
    ops.push({
      updateOne: {
        filter: {
          _id: bill._id as ObjectId,
          countryId: "TER",
          status: { $in: OPEN_BILL_STATUSES },
          "npcCoSponsors.party": { $ne: chosen.party },
        },
        update,
      },
    });
  }
  if (ops.length > 0) {
    const writeResult = await billsCollection<Document>(db).bulkWrite(ops, { ordered: false });
    result.coSponsorships = writeResult.matchedCount;
  }
  return result;
}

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
 * never changed.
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
