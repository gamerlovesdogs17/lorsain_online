import { ObjectId, type AnyBulkWriteOperation, type Db, type Document } from "mongodb";
import { billsCollection } from "@/lib/db/repositories/bills";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { legislationTypesCollection } from "@/lib/db/repositories/legislationTypes";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { terenaDutyIsSuspended } from "@/lib/countries/ter/rules/actingDuties";
import {
  chooseNpcAmendmentConcern,
  planNpcCoSponsorship,
  proposeNpcCommitteeAmendment,
} from "@/lib/countries/ter/rules/npcPoliticalStrategy";
import {
  planNpcCoalitionProvisionAmendment,
  type CoalitionPolicyOptionLike,
} from "@/lib/countries/ter/rules/coalitionAmendment";
import { finite, shortText, toObjectId } from "./npcHostUtils";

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
  provisionAmendments: number;
  skipped: number;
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

function zeroRecordedVotes(bill: Document): boolean {
  return (
    finite(bill.votesFor) === 0 &&
    finite(bill.votesAgainst) === 0 &&
    finite(bill.votesAbstain) === 0 &&
    (!bill.votes || typeof bill.votes !== "object" || Object.keys(bill.votes).length === 0)
  );
}

/**
 * Bounded NPC bargaining: a partner party whose platform is close to the
 * sponsor joins a live bill as a seated Assembly member co-sponsor and records
 * the committee amendment it asks for in return. When the amendment asks to
 * limit cost or narrow scope, the agreed compromise also moves the bill's
 * policy provision to a compatible, more moderate option from the law
 * catalogue before any vote is recorded. Each bill gets at most one new partner
 * per turn and an existing partner is never duplicated.
 */
export async function processNpcBillCoalitions(
  db: Db,
  input: NpcBillCoalitionInput
): Promise<NpcBillCoalitionResult> {
  const result: NpcBillCoalitionResult = {
    billsConsidered: 0,
    coSponsorships: 0,
    provisionAmendments: 0,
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
          category: 1,
          sponsorParty: 1,
          npcCoSponsors: 1,
          proposedAt: 1,
          provisions: 1,
          votes: 1,
          votesFor: 1,
          votesAgainst: 1,
          votesAbstain: 1,
        },
      }
    )
    .sort({ proposedAt: -1, _id: 1 })
    .limit(maxBills)
    .toArray();
  if (bills.length === 0) return result;

  const typeIds = new Set<string>();
  for (const bill of bills) {
    for (const provision of (bill.provisions ?? []) as Array<{ legislationTypeId?: unknown }>) {
      if (typeof provision?.legislationTypeId === "string") {
        typeIds.add(provision.legislationTypeId);
      }
    }
  }
  const optionsByTypeId: Record<string, CoalitionPolicyOptionLike[]> = {};
  if (typeIds.size > 0) {
    const typeDocs = await legislationTypesCollection<Document>(db)
      .find({ _id: { $in: [...typeIds] } } as never, {
        projection: { _id: 1, policyOptions: 1 },
      })
      .toArray();
    for (const row of typeDocs) {
      optionsByTypeId[String(row._id)] = Array.isArray(row.policyOptions)
        ? (row.policyOptions as CoalitionPolicyOptionLike[])
        : [];
    }
  }

  const ops: AnyBulkWriteOperation<Document>[] = [];
  const amendedBillIds: ObjectId[] = [];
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
    const concern = chooseNpcAmendmentConcern(
      `Assembly committee ${String(bill.category ?? "")}`,
      billTitle
    );
    const amendment = proposeNpcCommitteeAmendment({
      billTitle,
      committeeName: "relevant Assembly committee",
      partyName: chosen.partner.name,
      concern,
    });
    const plan = planNpcCoalitionProvisionAmendment({
      concern,
      provisions: bill.provisions as unknown[] | undefined,
      optionsByTypeId,
    });
    let provisionFields: Document | null = null;
    if (plan && zeroRecordedVotes(bill)) {
      const provisions = [...((bill.provisions ?? []) as Document[])];
      const prior = (provisions[plan.provisionIndex] ?? {}) as Document;
      const next: Document = {
        ...prior,
        policyOptionId: plan.to.optionId,
        effectDirection: plan.to.effectDirection,
        economic: plan.to.economic,
        social: plan.to.social,
        policyOptionNameSnapshot: plan.to.name,
      };
      if (plan.to.explanation) next.policyOptionExplanationSnapshot = plan.to.explanation;
      else delete next.policyOptionExplanationSnapshot;
      provisions[plan.provisionIndex] = next;
      provisionFields = { provisions };
      if (plan.provisionIndex === 0) {
        provisionFields.legislationTypeId = plan.legislationTypeId;
        provisionFields.effectDirection = plan.to.effectDirection;
      }
      amendedBillIds.push(bill._id as ObjectId);
    }
    const amendmentText = provisionFields
      ? shortText(
          `${amendment.text} Agreed provision change: ${plan!.from.name} becomes ${plan!.to.name}.`,
          900
        )
      : amendment.text;
    const bargain: Document = {
      party: chosen.party,
      partyName: chosen.partner.name,
      leaderNppId: leader._id,
      leaderName: String(leader.name ?? "Assembly member"),
      amendment: {
        title: shortText(amendment.title, 120),
        text: amendmentText,
      },
      status: "agreed",
      agreedTurn: input.currentTurn,
      agreedAt: input.now,
      ...(provisionFields && plan
        ? {
            appliedChange: {
              legislationTypeId: plan.legislationTypeId,
              fromOptionId: plan.from.optionId,
              fromOptionName: plan.from.name,
              toOptionId: plan.to.optionId,
              toOptionName: plan.to.name,
              effectDirection: plan.to.effectDirection,
              economic: plan.to.economic,
              social: plan.to.social,
            },
          }
        : {}),
    };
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
        npcBargains: bargain,
      },
      $set: { updatedAt: input.now, ...(provisionFields ?? {}) },
    };
    ops.push({
      updateOne: {
        filter: {
          _id: bill._id as ObjectId,
          countryId: "TER",
          status: { $in: OPEN_BILL_STATUSES },
          "npcCoSponsors.party": { $ne: chosen.party },
          ...(provisionFields
            ? {
                votesFor: 0,
                votesAgainst: 0,
                votesAbstain: 0,
                "npcBargains.appliedChange": { $exists: false },
              }
            : {}),
        },
        update,
      },
    });
  }
  if (ops.length > 0) {
    const writeResult = await billsCollection<Document>(db).bulkWrite(ops, { ordered: false });
    result.coSponsorships = writeResult.matchedCount;
    if (amendedBillIds.length > 0) {
      result.provisionAmendments = await billsCollection<Document>(db).countDocuments({
        _id: { $in: amendedBillIds },
        "npcBargains.appliedChange": { $exists: true },
      });
    }
  }
  return result;
}
