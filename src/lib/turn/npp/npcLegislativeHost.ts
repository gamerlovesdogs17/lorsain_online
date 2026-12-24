import { createHash } from "node:crypto";
import { ObjectId, type AnyBulkWriteOperation, type Db, type Document } from "mongodb";
import { billsCollection } from "@/lib/db/repositories/bills";
import { legislationTypesCollection } from "@/lib/db/repositories/legislationTypes";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { terenaAssemblyLeadershipTermsCollection } from "@/lib/db/repositories/terenaAssemblyLeadershipTerms";
import { terenaWhipRecommendationsCollection } from "@/lib/db/repositories/terenaWhipRecommendations";
import {
  billSignalFromProvision,
  canonicalPartyPlatform,
} from "@/lib/countries/ter/politics/rules";
import { planNpcWhipRecommendation, type NpcWhipChoice } from "./npcLegislativeRules";
import { finite, toObjectId } from "./npcHostUtils";

export interface NpcWhipRecommendationInput {
  now: Date;
  currentTurn: number;
  maxWhips?: number;
  maxBillsPerWhip?: number;
}

export interface NpcWhipRecommendationResult {
  whipsProcessed: number;
  billsConsidered: number;
  issued: number;
  superseded: number;
  skipped: number;
}

const OPEN_BILL_STATUSES = ["proposed", "active", "active_both", "active_other"];

function recommendationId(party: string, billId: ObjectId, turn: number, choice: string): ObjectId {
  return new ObjectId(
    createHash("sha256")
      .update(`npc-whip:${party}:${billId.toHexString()}:${turn}:${choice}`)
      .digest("hex")
      .slice(0, 24)
  );
}

export async function processNpcWhipRecommendations(
  db: Db,
  input: NpcWhipRecommendationInput
): Promise<NpcWhipRecommendationResult> {
  const result: NpcWhipRecommendationResult = {
    whipsProcessed: 0,
    billsConsidered: 0,
    issued: 0,
    superseded: 0,
    skipped: 0,
  };
  const maxWhips = Math.max(1, Math.min(input.maxWhips ?? 100, 500));
  const maxBills = Math.max(1, Math.min(input.maxBillsPerWhip ?? 20, 100));
  const terms = await terenaAssemblyLeadershipTermsCollection<Document>(db)
    .find(
      {
        countryId: "TER",
        office: "whip",
        endedTurn: null,
        isNPP: true,
        nppId: { $ne: null },
      },
      {
        projection: {
          _id: 1,
          party: 1,
          partyName: 1,
          holderIdentity: 1,
          holderName: 1,
          nppId: 1,
          isNPP: 1,
        },
      }
    )
    .limit(maxWhips)
    .toArray();
  if (terms.length === 0) return result;

  const nppIds = terms
    .map((term) => toObjectId(term.nppId))
    .filter((id): id is ObjectId => id !== null);
  const partyIds = [...new Set(terms.map((term) => String(term.party)))];
  const [whipNpps, partyDocs, bills] = await Promise.all([
    nppsCollection<Document>(db)
      .find(
        { _id: { $in: nppIds } },
        {
          projection: {
            _id: 1,
            retiredAt: 1,
            personality: 1,
            politicalProfile: 1,
          },
        }
      )
      .toArray(),
    politicalPartiesCollection<Document>(db)
      .find(
        {
          countryId: "TER",
          sequentialId: { $in: partyIds.map((id) => Number(id)).filter(Number.isFinite) },
        },
        { projection: { sequentialId: 1, issuePositions: 1, canonicalPartyId: 1 } }
      )
      .toArray(),
    billsCollection<Document>(db)
      .find(
        { countryId: "TER", status: { $in: OPEN_BILL_STATUSES } },
        {
          projection: {
            _id: 1,
            title: 1,
            provisions: 1,
            legislationTypeId: 1,
            status: 1,
            votingEndsOnTurn: 1,
            sponsorParty: 1,
            npcCoSponsors: 1,
            npcBargains: 1,
          },
        }
      )
      .sort({ votingEndsOnTurn: 1 })
      .limit(maxBills * 5)
      .toArray(),
  ]);
  const nppById = new Map(whipNpps.map((npp) => [(npp._id as ObjectId).toHexString(), npp]));
  const partyById = new Map(partyDocs.map((party) => [String(party.sequentialId), party]));

  const provisionTypeIds = new Set<string>();
  for (const bill of bills) {
    if (typeof bill.legislationTypeId === "string") provisionTypeIds.add(bill.legislationTypeId);
    if (Array.isArray(bill.provisions)) {
      for (const provision of bill.provisions as Array<{ legislationTypeId?: unknown }>) {
        if (typeof provision?.legislationTypeId === "string") {
          provisionTypeIds.add(provision.legislationTypeId);
        }
      }
    }
  }
  const typeDocs = provisionTypeIds.size
    ? await legislationTypesCollection<Document>(db)
        .find({ _id: { $in: [...provisionTypeIds] } } as never, {
          projection: { _id: 1, policyOptions: 1 },
        })
        .toArray()
    : [];
  const typeById = new Map(typeDocs.map((row) => [String(row._id), row]));
  const optionsByTypeId: Record<string, unknown> = {};
  for (const row of typeDocs) optionsByTypeId[String(row._id)] = row.policyOptions;

  const billIds = bills.map((bill) => bill._id as ObjectId);
  const existingRows = billIds.length
    ? await terenaWhipRecommendationsCollection<Document>(db)
        .find(
          { countryId: "TER", active: true, billId: { $in: billIds } },
          { projection: { billId: 1, party: 1, recommendation: 1 } }
        )
        .toArray()
    : [];
  const existingByKey = new Map(
    existingRows.map((row) => [
      `${(row.billId as ObjectId).toHexString()}:${String(row.party)}`,
      String(row.recommendation) as NpcWhipChoice,
    ])
  );

  const coalitionPartnersByBill = new Map<string, string[]>();
  for (const bill of bills) {
    const parties = new Set<string>();
    if (typeof bill.sponsorParty === "string" && bill.sponsorParty) parties.add(bill.sponsorParty);
    if (Array.isArray(bill.npcCoSponsors)) {
      for (const row of bill.npcCoSponsors as Array<{ party?: unknown }>) {
        if (typeof row?.party === "string" && row.party) parties.add(row.party);
      }
    }
    if (Array.isArray(bill.npcBargains)) {
      for (const row of bill.npcBargains as Array<{ party?: unknown }>) {
        if (typeof row?.party === "string" && row.party) parties.add(row.party);
      }
    }
    coalitionPartnersByBill.set((bill._id as ObjectId).toHexString(), [...parties]);
  }

  const ops: AnyBulkWriteOperation<Document>[] = [];
  for (const term of terms) {
    const nppId = toObjectId(term.nppId);
    const npp = nppId ? nppById.get(nppId.toHexString()) : null;
    if (!npp || npp.retiredAt != null) {
      result.skipped++;
      continue;
    }
    result.whipsProcessed++;
    const partyId = String(term.party);
    const party = partyById.get(partyId);
    const positions =
      (party?.issuePositions as Record<string, number> | undefined) ??
      canonicalPlatformFor(party?.canonicalPartyId as string | null | undefined);
    const profile = (npp.politicalProfile ?? {}) as { institutionalLoyalty?: number };
    const personality = (npp.personality ?? {}) as { stubbornness?: number };
    let considered = 0;

    for (const bill of bills) {
      if (considered >= maxBills) break;
      const billId = bill._id as ObjectId;
      const signal = billSignalFromProvision(
        bill.provisions as never,
        typeById.get(String(bill.legislationTypeId))?.policyOptions as never,
        optionsByTypeId as never
      );
      const key = `${billId.toHexString()}:${partyId}`;
      const plan = planNpcWhipRecommendation({
        platform: positions,
        signal,
        institutionalLoyalty: finite(profile.institutionalLoyalty, 50),
        stubbornness: finite(personality.stubbornness, 50),
        existing: existingByKey.get(key) ?? null,
        partyId,
        coalitionPartners: coalitionPartnersByBill.get(billId.toHexString()) ?? [],
      });
      considered++;
      result.billsConsidered++;
      if (!plan.changed) continue;
      if (plan.recommendation === "abstain") {
        ops.push({
          updateMany: {
            filter: { countryId: "TER", party: partyId, billId, active: true },
            update: { $set: { active: false, supersededAt: input.now } },
          },
        });
        result.superseded++;
        continue;
      }
      ops.push({
        updateMany: {
          filter: { countryId: "TER", party: partyId, billId, active: true },
          update: { $set: { active: false, supersededAt: input.now } },
        },
      });
      ops.push({
        updateOne: {
          filter: {
            _id: recommendationId(partyId, billId, input.currentTurn, plan.recommendation),
          },
          update: {
            $setOnInsert: {
              countryId: "TER",
              party: partyId,
              billId,
              issuedByIdentity: String(term.holderIdentity),
              issuedByName: String(term.holderName),
              recommendation: plan.recommendation,
              note: plan.reason,
              issuedTurn: input.currentTurn,
              issuedAt: input.now,
              active: true,
              supersededAt: null,
            },
          },
          upsert: true,
        },
      });
      result.issued++;
    }
  }
  if (ops.length > 0) {
    await terenaWhipRecommendationsCollection<Document>(db).bulkWrite(ops, { ordered: true });
  }
  return result;
}

function canonicalPlatformFor(canonicalId: string | null | undefined): Record<string, number> {
  return canonicalId ? canonicalPartyPlatform(canonicalId) : {};
}
