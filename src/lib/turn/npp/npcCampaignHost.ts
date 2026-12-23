import { ObjectId, type AnyBulkWriteOperation, type Db, type Document } from "mongodb";
import type { CountryId } from "@/lib/constants/countries";
import { getGameStatePresetOrDefault } from "@/lib/db/collections/gameState";
import { campaignsCollection } from "@/lib/db/repositories/campaigns";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { nppEndorsementsCollection } from "@/lib/db/repositories/nppEndorsements";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { CAMPAIGN_ACTIVITY_HISTORY_CAP } from "@/lib/campaigns/constants/activityHistory";
import {
  campaignAnchorToLocal,
  campaignLocalRate,
  loadCampaignCurrencyRates,
  loadCampaignPriceLevel,
} from "@/lib/campaigns/campaignCurrency";
import { isCampaignUpgradeGeneralPhase } from "@/lib/elections/phases";
import type { GameTimeContext } from "@/lib/time/gameTime";
import { planNpcCampaignAction, type NpcCampaignTree } from "./npcCampaignRules";

export interface NpcCampaignManagementInput {
  now: Date;
  currentTurn: number;
  countryScope?: readonly CountryId[];
  maxCampaigns?: number;
}

export interface NpcCampaignManagementResult {
  processed: number;
  upgrades: number;
  outreach: number;
  withdrawals: number;
  skipped: number;
}

const TREE_FIELDS = {
  fundraising: "fundraisingTree",
  groundGame: "groundGameTree",
  mediaSpending: "mediaSpendingTree",
  oppositionResearch: "oppositionResearchTree",
} as const;

function treeFromDoc(row: Document, field: string): NpcCampaignTree | undefined {
  const raw = row[field];
  if (!raw || typeof raw !== "object") return undefined;
  const tree = raw as Partial<NpcCampaignTree>;
  return {
    starter: tree.starter === true,
    a: Number.isFinite(tree.a) ? Number(tree.a) : 0,
    b: Number.isFinite(tree.b) ? Number(tree.b) : 0,
    c: Number.isFinite(tree.c) ? Number(tree.c) : 0,
  };
}

function finite(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function activityHistoryLastTurn(row: Document): number | null {
  const history = row.activityHistory;
  if (!Array.isArray(history) || history.length === 0) return null;
  const last = history[history.length - 1] as { turnNumber?: unknown };
  return typeof last?.turnNumber === "number" && Number.isFinite(last.turnNumber)
    ? last.turnNumber
    : null;
}

function toObjectId(value: unknown): ObjectId | null {
  return value instanceof ObjectId ? value : null;
}

function gameTimeFor(input: NpcCampaignManagementInput): GameTimeContext {
  return {
    currentTurn: input.currentTurn,
    effectiveNow: input.now,
  } as GameTimeContext;
}

export async function processNpcCampaignManagement(
  db: Db,
  input: NpcCampaignManagementInput
): Promise<NpcCampaignManagementResult> {
  const result: NpcCampaignManagementResult = {
    processed: 0,
    upgrades: 0,
    outreach: 0,
    withdrawals: 0,
    skipped: 0,
  };
  const maxCampaigns = Math.max(1, Math.min(input.maxCampaigns ?? 500, 2000));
  const campaigns = await campaignsCollection<Document>(db)
    .find(
      { candidateIsNPP: true, status: { $ne: "archived" } },
      {
        projection: {
          _id: 1,
          electionId: 1,
          candidateId: 1,
          candidateIsNPP: 1,
          status: 1,
          funds: 1,
          actions: 1,
          campaignStrength: 1,
          oppositionTargetId: 1,
          oppositionTargetName: 1,
          fundraisingTree: 1,
          oppositionResearchTree: 1,
          groundGameTree: 1,
          mediaSpendingTree: 1,
          activityHistory: { $slice: -1 },
        },
      }
    )
    .limit(maxCampaigns)
    .toArray();
  if (campaigns.length === 0) return result;

  const electionIds = [
    ...new Map(
      campaigns
        .map((campaign) => toObjectId(campaign.electionId))
        .filter((id): id is ObjectId => id !== null)
        .map((id) => [id.toHexString(), id])
    ).values(),
  ];
  const elections = await electionsCollection<Document>(db)
    .find(
      { _id: { $in: electionIds } },
      {
        projection: {
          _id: 1,
          countryId: 1,
          status: 1,
          startTurn: 1,
          primaryEndTurn: 1,
          primaryEndTime: 1,
          endTurn: 1,
          endTime: 1,
        },
      }
    )
    .toArray();
  const electionById = new Map(
    elections
      .filter((election) => {
        const status = election.status;
        if (status !== "active" && status !== "upcoming") return false;
        if (!input.countryScope || input.countryScope.length === 0) return true;
        return input.countryScope.includes(election.countryId as CountryId);
      })
      .map((election) => [(election._id as ObjectId).toHexString(), election])
  );
  if (electionById.size === 0) return result;

  const activeElectionIds = [...electionById.values()].map((row) => row._id as ObjectId);
  const candidateRows = await electionCandidatesCollection<Document>(db)
    .find(
      { electionId: { $in: activeElectionIds }, status: "active" },
      {
        projection: {
          _id: 1,
          electionId: 1,
          characterId: 1,
          characterName: 1,
          nppId: 1,
          isNPP: 1,
          party: 1,
          support: 1,
          campaignSuspended: 1,
        },
      }
    )
    .toArray();
  const candidatesByElection = new Map<string, Document[]>();
  for (const row of candidateRows) {
    const key = (row.electionId as ObjectId).toHexString();
    const list = candidatesByElection.get(key) ?? [];
    list.push(row);
    candidatesByElection.set(key, list);
  }

  const nppIds = [
    ...new Map(
      campaigns
        .map((campaign) => toObjectId(campaign.candidateId))
        .filter((id): id is ObjectId => id !== null)
        .map((id) => [id.toHexString(), id])
    ).values(),
  ];
  const npps = await nppsCollection<Document>(db)
    .find(
      { _id: { $in: nppIds } },
      {
        projection: {
          _id: 1,
          name: 1,
          party: 1,
          countryId: 1,
          personality: 1,
          politicalProfile: 1,
          favorability: 1,
          politicalInfluence: 1,
          currentOffice: 1,
          retiredAt: 1,
        },
      }
    )
    .toArray();
  const nppById = new Map(npps.map((row) => [(row._id as ObjectId).toHexString(), row]));

  const endorsementRows = await nppEndorsementsCollection<Document>(db)
    .find(
      { electionId: { $in: activeElectionIds }, isActive: true },
      { projection: { electionId: 1, candidateId: 1 } }
    )
    .toArray();
  const endorsementCounts = new Map<string, number>();
  for (const row of endorsementRows) {
    const key = `${(row.electionId as ObjectId).toHexString()}:${(row.candidateId as ObjectId).toHexString()}`;
    endorsementCounts.set(key, (endorsementCounts.get(key) ?? 0) + 1);
  }

  const [rates, priceLevel, preset] = await Promise.all([
    loadCampaignCurrencyRates(db),
    loadCampaignPriceLevel(db),
    getGameStatePresetOrDefault(db),
  ]);
  const gameTime = gameTimeFor(input);
  const campaignOps: AnyBulkWriteOperation<Document>[] = [];
  const candidateOps: AnyBulkWriteOperation<Document>[] = [];

  for (const campaign of campaigns) {
    const electionId = toObjectId(campaign.electionId);
    const candidateId = toObjectId(campaign.candidateId);
    if (!electionId || !candidateId) {
      result.skipped++;
      continue;
    }
    const election = electionById.get(electionId.toHexString());
    if (!election) {
      result.skipped++;
      continue;
    }
    const npp = nppById.get(candidateId.toHexString());
    if (!npp || npp.retiredAt != null) {
      result.skipped++;
      continue;
    }
    if (typeof election.countryId !== "string" || election.countryId.length === 0) {
      result.skipped++;
      continue;
    }
    const campaignCandidates = candidatesByElection.get(electionId.toHexString()) ?? [];
    const candidate = campaignCandidates.find((row) => {
      const characterId = toObjectId(row.characterId);
      const nppId = toObjectId(row.nppId);
      return (
        (characterId && characterId.equals(candidateId)) || (nppId && nppId.equals(candidateId))
      );
    });
    if (!candidate || candidate.campaignSuspended === true) {
      result.skipped++;
      continue;
    }

    const rivals = campaignCandidates.filter((row) => row !== candidate);
    let rival: Document | null = null;
    for (const row of rivals) {
      if (!rival || finite(row.support, 50) > finite(rival.support, 50)) rival = row;
    }

    const countryId = election.countryId;
    const ratePreset = preset;
    const localRate = Math.max(campaignLocalRate(countryId, rates, ratePreset), 0.0001);
    const priceBasis = Math.max(0.0001, finite(priceLevel, 1));
    const fundsAnchor = Math.max(0, finite(campaign.funds)) / (localRate * priceBasis);
    const trees = {
      fundraising: treeFromDoc(campaign, TREE_FIELDS.fundraising),
      groundGame: treeFromDoc(campaign, TREE_FIELDS.groundGame),
      mediaSpending: treeFromDoc(campaign, TREE_FIELDS.mediaSpending),
      oppositionResearch: treeFromDoc(campaign, TREE_FIELDS.oppositionResearch),
    };
    const profile = (npp.politicalProfile ?? {}) as {
      policyPriorities?: string[];
    };
    const personality = (npp.personality ?? {}) as {
      loyalty?: number;
      ambition?: number;
      stubbornness?: number;
    };
    const turnsToElection =
      typeof election.endTurn === "number" ? election.endTurn - input.currentTurn : null;
    const generalPhase = isCampaignUpgradeGeneralPhase(
      {
        primaryEndTurn: election.primaryEndTurn as number | null | undefined,
        primaryEndTime: election.primaryEndTime as Date | string | null | undefined,
        endTurn: election.endTurn as number | null | undefined,
        endTime: election.endTime as Date | null | undefined,
      },
      input.currentTurn,
      gameTime
    );

    const plan = planNpcCampaignAction({
      fundsAnchor,
      actions: finite(campaign.actions),
      campaignStrength: finite(campaign.campaignStrength),
      trees,
      electionActive: true,
      generalPhase,
      turnsToElection,
      currentTurn: input.currentTurn,
      lastActivityTurn: activityHistoryLastTurn(campaign),
      support: finite(candidate.support, 50),
      rivalSupport: rival ? finite(rival.support, 50) : null,
      incumbent: Boolean(npp.currentOffice),
      favorability: finite(npp.favorability, 50),
      politicalInfluence: finite(npp.politicalInfluence, 0),
      endorsementCount:
        endorsementCounts.get(`${electionId.toHexString()}:${candidateId.toHexString()}`) ?? 0,
      personality: {
        loyalty: finite(personality.loyalty, 50),
        ambition: finite(personality.ambition, 50),
        stubbornness: finite(personality.stubbornness, 50),
      },
      policyPriorities: profile.policyPriorities,
    });
    result.processed++;

    if (plan.action === "withdraw") {
      candidateOps.push({
        updateOne: {
          filter: { _id: candidate._id as ObjectId, status: "active", isNPP: true },
          update: {
            $set: {
              status: "withdrawn",
              withdrawnAt: input.now,
            },
          },
        },
      });
      campaignOps.push({
        updateOne: {
          filter: {
            _id: campaign._id as ObjectId,
            candidateIsNPP: true,
            status: { $ne: "archived" },
          },
          update: {
            $set: {
              status: "archived",
              archivedAt: input.now,
              archivedReason: "withdrawn",
              updatedAt: input.now,
            },
          },
        },
      });
      result.withdrawals++;
      continue;
    }

    if (plan.action === "upgrade" && plan.lever) {
      const costLocal = campaignAnchorToLocal(
        plan.fundsCostAnchor * priceBasis,
        countryId,
        rates,
        ratePreset
      );
      const lumpLocal = plan.lumpSumAnchor
        ? campaignAnchorToLocal(plan.lumpSumAnchor * priceBasis, countryId, rates, ratePreset)
        : 0;
      const field = TREE_FIELDS[plan.lever];
      const tree = trees[plan.lever] ?? { starter: false, a: 0, b: 0, c: 0 };
      const branch = plan.branch ?? null;
      const guard: Record<string, unknown> = {
        _id: campaign._id as ObjectId,
        candidateIsNPP: true,
        status: { $ne: "archived" },
        funds: { $gte: costLocal },
        actions: { $gte: plan.actionsCost },
      };
      if (branch === null) guard[`${field}.starter`] = { $ne: true };
      else {
        guard[`${field}.starter`] = true;
        guard[`${field}.${branch}`] = tree[branch];
      }
      const setFields: Record<string, unknown> = { updatedAt: input.now };
      const incFields: Record<string, number> = {
        funds: -costLocal + lumpLocal,
        actions: -plan.actionsCost,
        totalFundsSpent: costLocal,
        totalActionsSpent: plan.actionsCost,
        spendThisTurn: costLocal,
      };
      if (branch === null) {
        setFields[field] = { starter: true, a: 0, b: 0, c: 0 };
      } else {
        incFields[`${field}.${branch}`] = 1;
      }
      if (plan.lever === "oppositionResearch") {
        const targetId = rival ? (toObjectId(rival.characterId) ?? toObjectId(rival.nppId)) : null;
        const targetName =
          rival && typeof rival.characterName === "string" ? rival.characterName : null;
        const existingTarget = toObjectId(campaign.oppositionTargetId);
        const needsTarget = branch === null || plan.branch === "b" || !existingTarget;
        if (needsTarget && targetId && targetName) {
          setFields.oppositionTargetId = targetId;
          setFields.oppositionTargetName = targetName;
        }
      }
      const activity = {
        type: "upgrade",
        category: plan.lever,
        ...(branch ? { branch } : {}),
        newLevel: branch === null ? 1 : (plan.nextLevel ?? tree[branch] + 1),
        costFunds: costLocal,
        costActions: plan.actionsCost,
        timestamp: input.now,
        turnNumber: input.currentTurn,
      };
      campaignOps.push({
        updateOne: {
          filter: guard,
          update: {
            $inc: incFields,
            $set: setFields,
            $push: {
              activityHistory: { $each: [activity], $slice: -CAMPAIGN_ACTIVITY_HISTORY_CAP },
            },
          } as never,
        },
      });
      result.upgrades++;
      continue;
    }

    if (plan.action === "outreach" && plan.strengthPoints) {
      const costLocal = campaignAnchorToLocal(
        plan.fundsCostAnchor * priceBasis,
        countryId,
        rates,
        ratePreset
      );
      campaignOps.push({
        updateOne: {
          filter: {
            _id: campaign._id as ObjectId,
            candidateIsNPP: true,
            status: { $ne: "archived" },
            funds: { $gte: costLocal },
            actions: { $gte: plan.actionsCost },
          },
          update: {
            $inc: {
              campaignStrength: plan.strengthPoints,
              funds: -costLocal,
              actions: -plan.actionsCost,
              totalFundsSpent: costLocal,
              totalActionsSpent: plan.actionsCost,
              spendThisTurn: costLocal,
            },
            $set: { updatedAt: input.now },
          },
        },
      });
      result.outreach++;
      continue;
    }

    result.skipped++;
  }

  if (campaignOps.length > 0)
    await campaignsCollection<Document>(db).bulkWrite(campaignOps, { ordered: false });
  if (candidateOps.length > 0)
    await electionCandidatesCollection<Document>(db).bulkWrite(candidateOps, { ordered: false });
  return result;
}
