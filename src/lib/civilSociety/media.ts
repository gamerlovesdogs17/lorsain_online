import { createHash } from "node:crypto";
import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import type { CivilSocietyOrganization } from "@/lib/db/types/civilSociety";
import type { NewsCategory } from "@/lib/db/types/newsPost";
import { createSystemNewsPost } from "@/lib/news";
import { billsCollection } from "@/lib/db/repositories/bills";
import { unionsCollection } from "@/lib/db/repositories/unions";
import { corporationsCollection } from "@/lib/db/repositories/corporations";
import { bargainingCampaignsCollection } from "@/lib/db/repositories/bargainingCampaigns";
import { collectiveAgreementsCollection } from "@/lib/db/repositories/collectiveAgreements";
import { macroMetricsCollection } from "@/lib/db/repositories/macroMetrics";
import { statesCollection } from "@/lib/db/repositories/states";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import {
  civilSocietyCivicEventsCollection,
  civilSocietyOrganizationsCollection,
} from "@/lib/db/collections/civilSociety";
import type { CivilSocietyCivicEvent } from "@/lib/db/types/civilSociety";
import type { CivilSocietyConstitutionContext } from "./constitution";
import { inferIssueIdsFromBill, round1, mediaReachMultiplier } from "./rules";

interface StoryCandidate {
  key: string;
  issueIds: string[];
  regionIds: string[];
  category: NewsCategory;
  headline: string;
  body: string;
  facts: string[];
}

export interface MediaDeskResult {
  outletId: string;
  outletName: string;
  reports: number;
  editorials: number;
  skippedEditorial: string | null;
}

function deterministicPostId(parts: string): ObjectId {
  const hex = createHash("sha1").update(parts).digest("hex").slice(0, 24);
  return new ObjectId(hex);
}

function issueLabel(issueId: string | undefined): string {
  if (!issueId) return "public affairs";
  const labels: Record<string, string> = {
    ISS_LABOR: "labor and collective bargaining",
    ISS_WELFARE: "taxes and social provision",
    ISS_OWNERSHIP: "public ownership",
    ISS_TRADE: "trade and industrial policy",
    ISS_HOUSING: "housing and land use",
    ISS_CLIMATE: "climate and energy",
    ISS_LIBERTY: "civil liberties",
    ISS_IMMIGRATION: "immigration and integration",
    ISS_POLICING: "crime and policing",
    ISS_DECENT: "provincial autonomy",
    ISS_EXEC: "executive power",
    ISS_REFORM: "electoral and ethics reform",
    ISS_CONCORD: "Concord alignment",
    ISS_VASKARA: "policy toward Vaskara",
    ISS_DEFENSE: "defense spending",
    ISS_COURTS: "judicial independence",
  };
  return labels[issueId] ?? "public affairs";
}

function formatStatus(status: string): string {
  return status.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

async function gatherCandidates(db: Db, turn: number): Promise<StoryCandidate[]> {
  const [bills, campaigns, agreements, unions, corporations, events, judicialRow, states, metrics] =
    await Promise.all([
      billsCollection(db)
        .find(
          { countryId: "TER", status: { $in: ["signed", "active", "vetoed", "failed"] } },
          {
            projection: {
              _id: 1,
              title: 1,
              summary: 1,
              status: 1,
              sponsorName: 1,
              issueIds: 1,
              categories: 1,
              legislationTypeId: 1,
              policyDomain: 1,
              policyOptionIndex: 1,
              updatedAt: 1,
            },
          }
        )
        .sort({ updatedAt: -1 })
        .limit(18)
        .toArray(),
      bargainingCampaignsCollection(db)
        .find(
          { countryId: "TER" },
          {
            projection: {
              _id: 1,
              unionId: 1,
              employerCorporationId: 1,
              sectorType: 1,
              status: 1,
              currentOffer: 1,
              startTurn: 1,
              startedAtTurn: 1,
              escalationLevel: 1,
              lastActionTurn: 1,
              updatedAt: 1,
            },
          }
        )
        .sort({ updatedAt: -1 })
        .limit(12)
        .toArray(),
      collectiveAgreementsCollection(db)
        .find(
          { countryId: "TER" },
          {
            projection: {
              _id: 1,
              unionId: 1,
              employerCorporationId: 1,
              sectorType: 1,
              wageLevel: 1,
              startsAtTurn: 1,
              expiresAtTurn: 1,
              status: 1,
              updatedAt: 1,
            },
          }
        )
        .sort({ updatedAt: -1 })
        .limit(10)
        .toArray(),
      unionsCollection(db)
        .find({ countryId: "TER" }, { projection: { _id: 1, name: 1, sectorType: 1 } })
        .toArray(),
      corporationsCollection(db)
        .find({ countryId: "TER" }, { projection: { _id: 1, name: 1, type: 1 } })
        .toArray(),
      civilSocietyCivicEventsCollection<CivilSocietyCivicEvent>(db)
        .find(
          { countryId: "TER", status: { $in: ["active", "completed", "blocked"] } },
          {
            projection: {
              _id: 1,
              orgName: 1,
              kind: 1,
              title: 1,
              description: 1,
              issueId: 1,
              regionIds: 1,
              status: 1,
              actualParticipants: 1,
              startTurn: 1,
              endTurn: 1,
              outcomeSummary: 1,
              updatedAt: 1,
            },
          }
        )
        .sort({ updatedAt: -1 })
        .limit(14)
        .toArray(),
      countryGameStatesCollection(db).findOne(
        { _id: "TER" },
        { projection: { "terenaJudicial.cases": 1 } }
      ),
      statesCollection(db)
        .find({ countryId: "TER" }, { projection: { _id: 1, name: 1 } })
        .toArray(),
      macroMetricsCollection(db)
        .find(
          { countryId: "TER" },
          {
            projection: {
              _id: 1,
              "economic.unemploymentRate.value": 1,
              "economic.gdpGrowth.value": 1,
              "economic.costOfLiving.value": 1,
              "economic.costOfLiving.trend": 1,
            },
          }
        )
        .toArray(),
    ]);
  const unionName = new Map(unions.map((row) => [row._id.toHexString(), row.name]));
  const corpName = new Map(corporations.map((row) => [row._id.toHexString(), row.name]));
  const stateName = new Map(states.map((row) => [String(row._id), row.name ?? String(row._id)]));
  const out: StoryCandidate[] = [];

  for (const bill of bills) {
    const issueIds = inferIssueIdsFromBill(bill);
    const title = bill.title ?? "Legislation";
    const status = String(bill.status ?? "active");
    out.push({
      key: `bill:${bill._id.toHexString()}:${status}`,
      issueIds,
      regionIds: [],
      category: "legislation",
      headline: `${title}: ${formatStatus(status)}`,
      body: `The National Assembly record lists "${title}" as ${formatStatus(status).toLowerCase()}.${bill.sponsorName ? ` The recorded sponsor is ${bill.sponsorName}.` : ""}${bill.summary ? ` The official summary states: ${bill.summary}` : ""}`,
      facts: [`Bill: ${title}`, `Recorded status: ${formatStatus(status)}`],
    });
  }

  for (const agreement of agreements) {
    const union =
      unionName.get(agreement.unionId?.toHexString?.() ?? String(agreement.unionId)) ?? "the union";
    const employer =
      corpName.get(
        agreement.employerCorporationId?.toHexString?.() ?? String(agreement.employerCorporationId)
      ) ?? "the employer";
    const issueIds = ["ISS_LABOR", "ISS_WELFARE"];
    out.push({
      key: `agreement:${agreement._id.toHexString()}:${agreement.status}`,
      issueIds,
      regionIds: [],
      category: "general",
      headline: `${employer} and ${union} conclude collective agreement`,
      body: `A persisted collective agreement covers ${employer} and ${union} at a wage level of ${Number(agreement.wageLevel ?? 1).toFixed(2)}. The agreement records status ${formatStatus(String(agreement.status ?? "active"))} and runs through turn ${agreement.expiresAtTurn ?? 0}. The agreement sets a wage floor that the corporation turn applies while it is active.`,
      facts: [
        `Employer: ${employer}`,
        `Union: ${union}`,
        `Wage level: ${Number(agreement.wageLevel ?? 1).toFixed(2)}`,
        `Expires after turn: ${agreement.expiresAtTurn ?? 0}`,
      ],
    });
  }

  for (const campaign of campaigns) {
    const union =
      unionName.get(campaign.unionId?.toHexString?.() ?? String(campaign.unionId)) ?? "the union";
    const employer =
      corpName.get(
        campaign.employerCorporationId?.toHexString?.() ?? String(campaign.employerCorporationId)
      ) ?? "the employer";
    const status = String(campaign.status ?? "negotiating");
    const offerWage = Number(campaign.currentOffer?.wageLevel ?? 1);
    const issueIds = ["ISS_LABOR"];
    out.push({
      key: `campaign:${campaign._id.toHexString()}:${status}:${campaign.currentOffer?.revision ?? 0}`,
      issueIds,
      regionIds: [],
      category: "general",
      headline:
        status === "dispute"
          ? `Industrial dispute continues between ${union} and ${employer}`
          : `${union} and ${employer} in ${formatStatus(status).toLowerCase()} bargaining`,
      body: `A persisted bargaining campaign between ${union} and ${employer} is in ${formatStatus(status).toLowerCase()} status. The current recorded offer sets a wage level of ${offerWage.toFixed(2)}${campaign.escalationLevel && campaign.escalationLevel !== "none" ? `, with industrial action at ${formatStatus(String(campaign.escalationLevel)).toLowerCase()} level` : ""}. The campaign began on turn ${campaign.startedAtTurn ?? 0}.`,
      facts: [
        `Union: ${union}`,
        `Employer: ${employer}`,
        `Status: ${formatStatus(status)}`,
        `Current offer wage level: ${offerWage.toFixed(2)}`,
      ],
    });
  }

  for (const event of events) {
    const regionText = event.regionIds.length
      ? event.regionIds.map((id) => stateName.get(id) ?? id).join(", ")
      : "across Terena";
    out.push({
      key: `civic:${event._id.toHexString()}:${event.status}:${event.actualParticipants}`,
      issueIds: event.issueId ? [event.issueId] : [],
      regionIds: event.regionIds,
      category: "general",
      headline: `${event.orgName} ${event.kind}: ${event.title}`,
      body: `${event.orgName} organized a recorded ${event.kind} titled "${event.title}" in ${regionText}. The event record shows status ${formatStatus(event.status)}, ${event.actualParticipants} recorded participants and a scheduled run through turn ${event.endTurn}.${event.outcomeSummary ? ` Recorded outcome: ${event.outcomeSummary}` : ""}`,
      facts: [
        `Organizer: ${event.orgName}`,
        `Event: ${event.title}`,
        `Status: ${formatStatus(event.status)}`,
        `Recorded participants: ${event.actualParticipants}`,
      ],
    });
  }

  const judicialCases: Array<{
    id?: string;
    title?: string;
    status?: string;
    decidedTurn?: number;
    decidedDate?: string;
    decision?: string;
    outcome?: { reason?: string };
  }> = judicialRow?.terenaJudicial?.cases ?? [];
  for (const legalCase of judicialCases.slice(-8)) {
    if (legalCase.status !== "decided") continue;
    out.push({
      key: `court:${legalCase.id}:${legalCase.decidedTurn}`,
      issueIds: ["ISS_COURTS", "ISS_LIBERTY"],
      regionIds: [],
      category: "judicial",
      headline: `Constitutional Court rules in ${legalCase.title ?? "a constitutional case"}`,
      body: `The Constitutional Court decided ${legalCase.title ?? "a constitutional case"} on turn ${legalCase.decidedTurn ?? 0}. The recorded decision is ${formatStatus(String(legalCase.decision ?? legalCase.outcome?.reason ?? "decided"))}. ${legalCase.outcome?.reason ?? ""}`,
      facts: [
        `Case: ${legalCase.title ?? "Constitutional case"}`,
        `Decision: ${formatStatus(String(legalCase.decision ?? "decided"))}`,
        `Turn decided: ${legalCase.decidedTurn ?? 0}`,
      ],
    });
  }

  const regionList = states.slice(0, 21);
  for (const region of regionList) {
    const doc = metrics.find((row) => String(row._id) === String(region._id));
    const economic = doc?.economic as Record<string, unknown> | undefined;
    const unemployment = Number(
      (economic?.unemploymentRate as { value?: number } | undefined)?.value ?? 0
    );
    const growth = Number((economic?.gdpGrowth as { value?: number } | undefined)?.value ?? 0);
    const cost = Number(
      (economic?.costOfLiving as { value?: number; trend?: number } | undefined)?.value ?? 0
    );
    const costTrend = Number(
      (economic?.costOfLiving as { trend?: number } | undefined)?.trend ?? 0
    );
    const name = region.name ?? String(region._id);
    out.push({
      key: `macro:${turn}:${String(region._id)}`,
      issueIds: ["ISS_LABOR", "ISS_WELFARE", "ISS_TRADE"],
      regionIds: [String(region._id)],
      category: "general",
      headline: `${name} conditions: unemployment ${round1(unemployment)} percent`,
      body: `Persisted regional accounts for ${name} record unemployment of ${round1(unemployment)} percent, output growth of ${round1(growth)} percent and a cost of living index of ${round1(cost)}${Math.abs(costTrend) > 0.001 ? `, moving ${costTrend >= 0 ? "up" : "down"} ${Math.abs(round1(costTrend))} points` : ""}. These figures come from the turn ${turn} regional metrics.`,
      facts: [
        `Region: ${name}`,
        `Unemployment: ${round1(unemployment)} percent`,
        `Growth: ${round1(growth)} percent`,
      ],
    });
  }
  return out;
}

function newsworthiness(candidate: StoryCandidate): number {
  if (candidate.key.startsWith("agreement:")) return 6;
  if (candidate.key.startsWith("civic:")) return 5.5;
  if (candidate.key.startsWith("court:")) return 5;
  if (candidate.key.startsWith("campaign:")) return 4.5;
  if (candidate.key.startsWith("bill:")) return 4;
  if (candidate.key.startsWith("macro:")) return 0;
  return 1;
}

function relevanceScore(org: CivilSocietyOrganization, candidate: StoryCandidate): number {
  const priorities = org.mediaProfile?.reportingPriorities ?? org.issueIds;
  const issueMatches = candidate.issueIds.filter((issueId) => priorities.includes(issueId)).length;
  const regionMatches = candidate.regionIds.filter((regionId) =>
    (org.mediaProfile?.reachRegionIds ?? org.regionIds).includes(regionId)
  ).length;
  const nationalReach = (org.mediaProfile?.reachRegionIds ?? []).length === 0;
  return (
    issueMatches * 3 + regionMatches * 2 + (nationalReach ? 0.5 : 0) + newsworthiness(candidate)
  );
}

function editorialText(
  outlet: CivilSocietyOrganization,
  candidate: StoryCandidate,
  governingLean: number
): { headline: string; body: string } {
  const stance = outlet.mediaProfile?.editorialStance ?? 0;
  const diff = stance - governingLean;
  const leaning =
    Math.abs(diff) <= 0.2
      ? "a pragmatic reform course"
      : diff > 0
        ? "market-facing reform and fiscal restraint"
        : "social protection and public investment";
  return {
    headline: `Editorial: ${outlet.shortName} on ${candidate.headline.charAt(0).toLowerCase()}${candidate.headline.slice(1)}`,
    body: `This is an editorial expressing the view of ${outlet.name}, not a factual news report. Reacting to the recorded development (${candidate.headline}), the editorial board argues for ${leaning}. It cites the following persisted facts: ${candidate.facts.join("; ")}. The editorial is owned by ${outlet.mediaProfile?.ownership ?? "its publisher"}. It does not create new events or alter the underlying record.`,
  };
}

/**
 * Publish factual reports and clearly distinct editorials from persisted
 * records. Each outlet has a per-turn output cap and spends editorial capacity;
 * repeated stories are skipped by story key.
 */
export async function processMediaDeskTurn(
  db: Db,
  turn: number,
  now: Date,
  constitution: CivilSocietyConstitutionContext,
  outlets: CivilSocietyOrganization[]
): Promise<MediaDeskResult[]> {
  if (outlets.length === 0) return [];
  const candidates = await gatherCandidates(db, turn);
  const collection = civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db);
  const results: MediaDeskResult[] = [];
  const outletOps: AnyBulkWriteOperation<CivilSocietyOrganization>[] = [];
  for (const outlet of outlets) {
    const profile = outlet.mediaProfile;
    if (!profile || outlet.status !== "active") continue;
    const recent = new Set(profile.recentStoryKeys ?? []);
    const reachable = candidates
      .filter((candidate) => !recent.has(candidate.key))
      .map((candidate) => ({ candidate, score: relevanceScore(outlet, candidate) }))
      .sort(
        (left, right) =>
          right.score - left.score || left.candidate.key.localeCompare(right.candidate.key)
      );
    const maxReports = Math.max(
      0,
      Math.min(profile.reportsPerTurn, Math.floor(profile.editorialCapacity / 15))
    );
    let reports = 0;
    let editorials = 0;
    let skippedEditorial: string | null = null;
    const coveredKeys: string[] = [];
    const coveredStories: StoryCandidate[] = [];
    for (const { candidate, score } of reachable) {
      if (reports >= maxReports) break;
      if (score <= 0 && candidate.issueIds.length > 0) continue;
      const id = deterministicPostId(
        `civil-media:${turn}:${outlet._id.toHexString()}:report:${candidate.key}`
      );
      const regionIds =
        candidate.regionIds.length > 0
          ? candidate.regionIds
          : profile.reachRegionIds.length > 0
            ? profile.reachRegionIds
            : outlet.regionIds;
      await createSystemNewsPost(candidate.body, candidate.category, {
        db,
        id,
        title: candidate.headline,
        authorName: outlet.name,
        newsKind: "report",
        organizationId: outlet._id,
        organizationSlug: outlet.slug,
        sourceName: outlet.name,
        sourceOwnership: profile.ownership,
        editorialStance: profile.editorialStance,
        credibility: profile.credibility,
        eventRefs: [candidate.key],
        regionIds,
        civilSocietyTurn: turn,
      });
      reports += 1;
      coveredKeys.push(candidate.key);
      coveredStories.push(candidate);
    }
    const canEditorial =
      reports > 0 || coveredStories.length > 0 ? profile.editorialCapacity >= 25 : false;
    const licenseBlocked =
      constitution.pressRule.licenseRequiredForEditorials && profile.licenseStatus === "restricted";
    const playerManaged = outlet.leadership?.kind === "character";
    if (licenseBlocked)
      skippedEditorial =
        "A communications licence restriction blocks editorials under the operative press law.";
    else if (playerManaged && coveredStories.length > 0)
      skippedEditorial = "Editorial space is reserved for the outlet's player editor.";
    const editorialAllowed =
      canEditorial &&
      !licenseBlocked &&
      !playerManaged &&
      editorials <
        Math.min(profile.editorialsPerTurn, constitution.pressRule.editorialCapPerTurn) &&
      coveredStories.length > 0;
    if (editorialAllowed) {
      const story = coveredStories[0]!;
      const text = editorialText(outlet, story, constitution.governingLean);
      const id = deterministicPostId(
        `civil-media:${turn}:${outlet._id.toHexString()}:editorial:${story.key}`
      );
      await createSystemNewsPost(text.body, story.category, {
        db,
        id,
        title: text.headline,
        authorName: outlet.name,
        newsKind: "editorial",
        organizationId: outlet._id,
        organizationSlug: outlet.slug,
        sourceName: outlet.name,
        sourceOwnership: profile.ownership,
        editorialStance: profile.editorialStance,
        credibility: profile.credibility,
        eventRefs: [story.key],
        regionIds:
          story.regionIds.length > 0
            ? story.regionIds
            : profile.reachRegionIds.length > 0
              ? profile.reachRegionIds
              : outlet.regionIds,
        civilSocietyTurn: turn,
      });
      editorials += 1;
    } else if (!skippedEditorial && coveredStories.length === 0) {
      skippedEditorial = "No new persisted story matched the outlet's reporting priorities.";
    }
    const capacitySpent = reports * 15 + editorials * 25;
    const nextKeys = [...coveredKeys, ...(profile.recentStoryKeys ?? [])].slice(0, 40);
    outletOps.push({
      updateOne: {
        filter: { _id: outlet._id },
        update: {
          $set: {
            "mediaProfile.editorialCapacity": Math.max(
              0,
              profile.editorialCapacity - capacitySpent
            ),
            "mediaProfile.recentStoryKeys": nextKeys,
            "mediaProfile.lastPublishedTurn": turn,
            ...(constitution.order.pressFreedom === "licensed_press" ||
            constitution.order.pressFreedom === "state_media_priority"
              ? {
                  "mediaProfile.licenseStatus":
                    profile.licenseStatus === "public_charter"
                      ? "public_charter"
                      : Math.abs(profile.editorialStance - constitution.governingLean) <= 0.45
                        ? "licensed"
                        : "restricted",
                }
              : {
                  "mediaProfile.licenseStatus":
                    profile.licenseStatus === "public_charter" ? "public_charter" : "licensed",
                }),
            updatedAt: now,
          },
        },
      },
    });
    results.push({
      outletId: outlet._id.toHexString(),
      outletName: outlet.name,
      reports,
      editorials,
      skippedEditorial,
    });
  }
  if (outletOps.length > 0) await collection.bulkWrite(outletOps);
  return results;
}

export function mediaReachSummary(
  profile: NonNullable<CivilSocietyOrganization["mediaProfile"]>,
  constitution: CivilSocietyConstitutionContext
): number {
  return round1(
    profile.audienceSize *
      mediaReachMultiplier(profile, constitution.pressRule, constitution.governingLean)
  );
}

export function issueDisplayName(issueId: string | undefined): string {
  return issueLabel(issueId);
}

export function outletPostCategory(category: string): NewsCategory {
  return category === "legislation" || category === "judicial" ? category : "general";
}
