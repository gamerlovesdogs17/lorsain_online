import { ObjectId, type AnyBulkWriteOperation, type Db, type Document } from "mongodb";
import type { CountryId } from "@/lib/constants/countries";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { platformAxisVector } from "@/lib/countries/ter/politics/rules";
import { planNpcPartyInvestment, planNpcPartyPlatform } from "./npcPartyRules";

export interface NpcPartyManagementInput {
  now: Date;
  currentTurn: number;
  countryScope?: readonly CountryId[];
  maxParties?: number;
}

export interface NpcPartyManagementResult {
  processed: number;
  platformUpdates: number;
  budgetUpdates: number;
  skipped: number;
}

function finite(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function toObjectId(value: unknown): ObjectId | null {
  return value instanceof ObjectId ? value : null;
}

function clampRound(value: number): number {
  return Math.max(-5, Math.min(5, Math.round(value)));
}

export async function processNpcPartyManagement(
  db: Db,
  input: NpcPartyManagementInput
): Promise<NpcPartyManagementResult> {
  const result: NpcPartyManagementResult = {
    processed: 0,
    platformUpdates: 0,
    budgetUpdates: 0,
    skipped: 0,
  };
  const maxParties = Math.max(1, Math.min(input.maxParties ?? 300, 1000));
  const filter: Record<string, unknown> = {
    chairNppId: { $ne: null },
    isDefunct: { $ne: true },
  };
  if (input.countryScope && input.countryScope.length > 0) {
    filter.countryId = { $in: [...input.countryScope] };
  }
  const parties = await politicalPartiesCollection<Document>(db)
    .find(filter, {
      projection: {
        _id: 1,
        countryId: 1,
        sequentialId: 1,
        treasury: 1,
        politicalStrength: 1,
        politicalStrengthCap: 1,
        psInvestmentBudget: 1,
        issuePositions: 1,
        platformRevision: 1,
        chairNppId: 1,
      },
    })
    .limit(maxParties)
    .toArray();
  if (parties.length === 0) return result;

  const chairIds = parties
    .map((party) => toObjectId(party.chairNppId))
    .filter((id): id is ObjectId => id !== null);
  const chairNpps = await nppsCollection<Document>(db)
    .find(
      { _id: { $in: chairIds } },
      {
        projection: {
          _id: 1,
          name: 1,
          retiredAt: 1,
          personality: 1,
          politicalProfile: 1,
          "policies.economic": 1,
          "policies.social": 1,
        },
      }
    )
    .toArray();
  const nppById = new Map(chairNpps.map((npp) => [(npp._id as ObjectId).toHexString(), npp]));

  const ops: AnyBulkWriteOperation<Document>[] = [];
  for (const party of parties) {
    const chairId = toObjectId(party.chairNppId);
    if (!chairId) {
      result.skipped++;
      continue;
    }
    const chair = nppById.get(chairId.toHexString());
    if (!chair || chair.retiredAt != null) {
      result.skipped++;
      continue;
    }
    result.processed++;
    const policies = (chair.policies ?? {}) as { economic?: number; social?: number };
    const profile = (chair.politicalProfile ?? {}) as {
      policyPriorities?: string[];
    };
    const personality = (chair.personality ?? {}) as { ambition?: number };
    const platformPlan = planNpcPartyPlatform({
      positions: (party.issuePositions ?? {}) as Record<string, number>,
      economicLean: finite(policies.economic),
      socialLean: finite(policies.social),
      policyPriorities: profile.policyPriorities,
      ambition: finite(personality.ambition, 50),
    });
    const investmentPlan = planNpcPartyInvestment({
      treasury: finite(party.treasury),
      politicalStrength: finite(party.politicalStrength),
      politicalStrengthCap: finite(party.politicalStrengthCap, 100),
      currentBudget: finite(party.psInvestmentBudget),
      leaderAmbition: finite(personality.ambition, 50),
      electionSoon: false,
    });

    const setFields: Record<string, unknown> = {};
    if (platformPlan.changed) {
      const axis = platformAxisVector(platformPlan.positions);
      setFields.issuePositions = platformPlan.positions;
      setFields.platformUpdatedAt = input.now;
      setFields.platformUpdatedByNppId = chairId;
      setFields.platformUpdatedByCharacterId = null;
      setFields.platformRevision = finite(party.platformRevision) + 1;
      setFields.economicPosition = clampRound(axis.economic);
      setFields.socialPosition = clampRound(axis.social);
      result.platformUpdates++;
    }
    if (investmentPlan.changed) {
      setFields.psInvestmentBudget = investmentPlan.budget;
      result.budgetUpdates++;
    }
    if (Object.keys(setFields).length === 0) continue;
    setFields.updatedAt = input.now;
    ops.push({
      updateOne: {
        filter: {
          _id: party._id as ObjectId,
          chairNppId: chairId,
          isDefunct: { $ne: true },
        },
        update: { $set: setFields },
      },
    });
  }
  if (ops.length > 0)
    await politicalPartiesCollection<Document>(db).bulkWrite(ops, { ordered: false });
  return result;
}
