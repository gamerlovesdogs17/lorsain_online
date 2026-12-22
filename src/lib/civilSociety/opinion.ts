import type { Db } from "mongodb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { macroMetricsCollection } from "@/lib/db/repositories/macroMetrics";
import { statesCollection } from "@/lib/db/repositories/states";
import { billsCollection } from "@/lib/db/repositories/bills";
import { governmentApprovalsCollection } from "@/lib/db/repositories/governmentApprovals";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { unionsCollection } from "@/lib/db/repositories/unions";
import { collectiveAgreementsCollection } from "@/lib/db/repositories/collectiveAgreements";
import { newsPostsCollection } from "@/lib/db/repositories/newsPosts";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import {
  civilSocietyAdvocacyCollection,
  civilSocietyCivicEventsCollection,
  civilSocietyOpinionSnapshotsCollection,
  civilSocietyOrganizationsCollection,
} from "@/lib/db/collections/civilSociety";
import type {
  CivilSocietyCivicEvent,
  CivilSocietyOpinionSnapshot,
  CivilSocietyOrganization,
} from "@/lib/db/types/civilSociety";
import type { NewsPost } from "@/lib/db/types/newsPost";
import type { ActiveModifier } from "@/lib/utils/approvalModifiers";
import { getNationalDocId } from "@/lib/constants/nationalScope";
import { loadCivilSocietyConstitution } from "./constitution";
import {
  computeOpinionSnapshot,
  inferBillDirection,
  inferIssueIdsFromBill,
  clamp,
  mediaInfluenceWeight,
  organizationInfluenceScore,
  organizationConstituentWeight,
  round1,
  round2,
  type OpinionMacroInput,
} from "./rules";

function metricValue(metric: unknown, fallback: number): number {
  if (typeof metric === "number" && Number.isFinite(metric)) return metric;
  if (metric && typeof metric === "object" && "value" in metric) {
    const value = (metric as { value?: unknown }).value;
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return fallback;
}

function metricTrend(metric: unknown): number {
  if (metric && typeof metric === "object" && "trend" in metric) {
    const trend = (metric as { trend?: unknown }).trend;
    if (typeof trend === "number" && Number.isFinite(trend)) return trend;
  }
  return 0;
}

export async function loadLatestOpinionSnapshot(
  db: Db,
  atOrBeforeTurn?: number
): Promise<CivilSocietyOpinionSnapshot | null> {
  const filter: Record<string, unknown> = { countryId: "TER" };
  if (typeof atOrBeforeTurn === "number") filter.turn = { $lte: atOrBeforeTurn };
  const row = await civilSocietyOpinionSnapshotsCollection<CivilSocietyOpinionSnapshot>(db)
    .find(filter)
    .sort({ turn: -1 })
    .limit(1)
    .next();
  return row ?? null;
}

export async function computeAndStoreOpinionSnapshot(
  db: Db,
  turn: number,
  now = new Date()
): Promise<CivilSocietyOpinionSnapshot> {
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1, preset: 1, resetWorldId: 1 } }
  );
  const effectiveTurn = Number.isFinite(turn) ? turn : (state?.currentTurn ?? 1);
  const [
    constitution,
    previous,
    approval,
    states,
    nationalMetric,
    regionMetrics,
    recentBills,
    events,
    advocacy,
    orgs,
    parties,
    unions,
    agreements,
    mediaPosts,
    judicialRow,
  ] = await Promise.all([
    loadCivilSocietyConstitution(db),
    loadLatestOpinionSnapshot(db, effectiveTurn - 1),
    governmentApprovalsCollection(db).findOne({ _id: "TER" }),
    statesCollection(db)
      .find({ countryId: "TER" }, { projection: { _id: 1, population: 1 } })
      .toArray(),
    macroMetricsCollection(db).findOne({ _id: getNationalDocId("TER") }),
    macroMetricsCollection(db)
      .find(
        { countryId: "TER" },
        {
          projection: {
            _id: 1,
            "economic.gdpGrowth.value": 1,
            "economic.unemploymentRate.value": 1,
            "economic.medianIncome.value": 1,
            "economic.costOfLiving.value": 1,
            "economic.costOfLiving.trend": 1,
            "economic.povertyRate.value": 1,
            "population.total.value": 1,
          },
        }
      )
      .toArray(),
    billsCollection(db)
      .find(
        { countryId: "TER", status: { $in: ["signed", "active"] } },
        {
          projection: {
            _id: 1,
            title: 1,
            summary: 1,
            status: 1,
            issueIds: 1,
            categories: 1,
            legislationTypeId: 1,
            policyDomain: 1,
            policyOptionIndex: 1,
            proposedAt: 1,
            updatedAt: 1,
          },
        }
      )
      .sort({ updatedAt: -1 })
      .limit(30)
      .toArray(),
    civilSocietyCivicEventsCollection<CivilSocietyCivicEvent>(db)
      .find({ countryId: "TER", status: { $in: ["active", "completed"] } })
      .sort({ updatedAt: -1 })
      .limit(80)
      .toArray(),
    civilSocietyAdvocacyCollection(db)
      .find(
        {
          countryId: "TER",
          turn: { $gte: effectiveTurn - 2 },
          active: { $ne: false },
        },
        { projection: { orgId: 1, kind: 1, stance: 1, issueId: 1 } }
      )
      .toArray(),
    civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db)
      .find({ countryId: "TER" }, { projection: { mediaProfile: 0 } })
      .toArray(),
    politicalPartiesCollection(db)
      .find({ countryId: "TER" }, { projection: { sequentialId: 1, economicPosition: 1 } })
      .toArray(),
    unionsCollection(db)
      .find(
        { countryId: "TER", suspended: { $ne: true } },
        { projection: { approval: 1, sectorType: 1 } }
      )
      .toArray(),
    collectiveAgreementsCollection(db)
      .countDocuments({
        countryId: "TER",
        active: { $ne: false },
        expiresAtTurn: { $gte: effectiveTurn },
      })
      .catch(() => 0),
    newsPostsCollection<NewsPost>(db)
      .find(
        {
          civilSocietyTurn: { $gte: effectiveTurn - 1, $lte: effectiveTurn },
          newsKind: { $in: ["report", "editorial"] },
        },
        {
          projection: {
            _id: 1,
            newsKind: 1,
            editorialStance: 1,
            organizationId: 1,
            regionIds: 1,
            isSystem: 1,
          },
        }
      )
      .toArray(),
    countryGameStatesCollection(db).findOne(
      { _id: "TER" },
      { projection: { "terenaJudicial.cases": 1 } }
    ),
  ]);

  // Media outlets are loaded separately with their media profiles.
  const outletDocs = await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db)
    .find({ countryId: "TER", category: "media" })
    .toArray();
  const outletByPostOrg = new Map(outletDocs.map((row) => [row._id.toHexString(), row]));

  const stateById = new Map(states.map((row) => [String(row._id), row]));
  const partyLean = new Map(
    parties.map((party) => [
      String(party.sequentialId),
      clamp(Number(party.economicPosition ?? 0) / 2, -1, 1),
    ])
  );
  const macroByRegion = new Map(regionMetrics.map((row) => [String(row._id), row]));
  const nationalEco = nationalMetric?.economic as Record<string, unknown> | undefined;
  const regions: OpinionMacroInput[] = states.map((state) => {
    const regionId = String(state._id);
    const doc = macroByRegion.get(regionId);
    const economic = doc?.economic as Record<string, unknown> | undefined;
    const population =
      Number(state.population ?? 0) ||
      metricValue((doc?.population as Record<string, unknown> | undefined)?.total, 0);
    return {
      regionId,
      gdpGrowth: metricValue(economic?.gdpGrowth, metricValue(nationalEco?.gdpGrowth, 0)),
      unemploymentRate: metricValue(
        economic?.unemploymentRate,
        metricValue(nationalEco?.unemploymentRate, 8)
      ),
      medianIncome: metricValue(economic?.medianIncome, metricValue(nationalEco?.medianIncome, 0)),
      costOfLivingTrend: metricTrend(economic?.costOfLiving),
      povertyRate: metricValue(economic?.povertyRate, metricValue(nationalEco?.povertyRate, 20)),
      population: Math.max(1, population),
    };
  });

  const bills = recentBills.map((bill) => ({
    id: bill._id.toHexString(),
    title: bill.title ?? "Legislation",
    status: bill.status,
    issueIds: inferIssueIdsFromBill(bill),
    direction: inferBillDirection(bill),
    turn: effectiveTurn,
  }));

  const activeOrgs = orgs.filter((org) => org.status === "active" && org.category !== "media");
  const orgById = new Map(activeOrgs.map((org) => [org._id.toHexString(), org]));
  let support = 0;
  let oppose = 0;
  let totalInfluence = 0;
  for (const org of activeOrgs) {
    const leetLean = org.leanPartyIds.length
      ? org.leanPartyIds.reduce((sum, partyId) => {
          const lean = partyLean.get(String(partyId)) ?? 0;
          return sum + lean;
        }, 0) / org.leanPartyIds.length
      : 0;
    const stance = clamp(-(leetLean - constitution.governingLean) * 1.4, -1, 1);
    const influence = organizationInfluenceScore(
      org,
      constitution.pressRule,
      constitution.governingLean
    );
    totalInfluence += influence;
    if (stance >= 0) support += stance * influence;
    else oppose += Math.abs(stance) * influence;
  }
  const advocacyMultiplier = new Map<string, number>();
  for (const record of advocacy) {
    const key = String(record.orgId);
    advocacyMultiplier.set(key, (advocacyMultiplier.get(key) ?? 0) + 1);
  }
  for (const [orgId, count] of advocacyMultiplier) {
    const org = orgById.get(orgId);
    if (!org) continue;
    const extra =
      Math.min(0.35, count * 0.08) *
      organizationInfluenceScore(org, constitution.pressRule, constitution.governingLean);
    totalInfluence += extra;
    // Active advocacy amplifies the organization's existing relationship with the government.
    const base = org.leanPartyIds.length
      ? org.leanPartyIds.reduce((sum, partyId) => sum + (partyLean.get(String(partyId)) ?? 0), 0) /
        org.leanPartyIds.length
      : 0;
    if (base >= constitution.governingLean) support += extra * 0.5;
    else oppose += extra * 0.5;
  }

  const reports = mediaPosts.filter((post) => post.newsKind === "report");
  const editorials = mediaPosts.filter((post) => post.newsKind === "editorial");
  const coveredOrgIds = new Set<string>();
  let stancePressure = 0;
  let publicAudience = 0;
  let totalAudience = 0;
  for (const post of editorials) {
    const orgId = post.organizationId?.toHexString();
    const outlet = orgId ? outletByPostOrg.get(orgId) : undefined;
    if (!outlet?.mediaProfile || !orgId) continue;
    coveredOrgIds.add(orgId);
    const weight = mediaInfluenceWeight(
      outlet.mediaProfile,
      constitution.pressRule,
      constitution.governingLean
    );
    const diff = outlet.mediaProfile.editorialStance - constitution.governingLean;
    const signal = diff >= 0 ? 1 : -1;
    stancePressure += signal * Math.min(1, Math.abs(diff) + 0.15) * weight;
  }
  for (const post of reports) {
    const orgId = post.organizationId?.toHexString();
    if (orgId) coveredOrgIds.add(orgId);
  }
  for (const outlet of outletDocs) {
    const profile = outlet.mediaProfile;
    if (!profile) continue;
    totalAudience += profile.audienceSize;
    if (profile.licenseStatus === "public_charter") publicAudience += profile.audienceSize;
  }

  const regionalActivity: Record<string, { events: number; participants: number; media: number }> =
    {};
  const ensureRegion = (regionId: string) => {
    regionalActivity[regionId] ??= { events: 0, participants: 0, media: 0 };
    return regionalActivity[regionId]!;
  };
  for (const event of events) {
    const targets = event.regionIds.length > 0 ? event.regionIds : [...stateById.keys()];
    const share = 1 / Math.max(1, targets.length);
    for (const regionId of targets) {
      if (!stateById.has(regionId)) continue;
      const entry = ensureRegion(regionId);
      entry.events += share;
      entry.participants += event.actualParticipants * share;
    }
  }
  for (const post of mediaPosts) {
    const targetRegions = post.regionIds ?? [];
    if (targetRegions.length === 0) continue;
    for (const regionId of targetRegions) {
      if (!stateById.has(regionId)) continue;
      ensureRegion(regionId).media += 1;
    }
  }

  const judicialCases = judicialRow?.terenaJudicial?.cases ?? [];
  const recentRulings = judicialCases.filter(
    (row: { status?: string; decidedTurn?: number }) =>
      row.status === "decided" &&
      typeof row.decidedTurn === "number" &&
      row.decidedTurn >= effectiveTurn - 6
  ).length;
  const averageUnionApproval =
    unions.length > 0
      ? unions.reduce((sum, union) => sum + (union.approval ?? 50), 0) / unions.length
      : 50;
  const courtAdvocacy = activeOrgs
    .filter((org) => org.category === "civil_liberties" || org.category === "civic_institution")
    .filter((org) =>
      org.issueIds.some((issueId) => issueId === "ISS_COURTS" || issueId === "ISS_LIBERTY")
    ).length;
  const institutionalInputs = {
    courts: round1(
      50 +
        Math.min(6, recentRulings * 2) +
        courtAdvocacy * 0.8 +
        (constitution.civilRule.restrictionReviewable ? 4 : -10) -
        (constitution.pressRule.licenseRequiredForEditorials ? 5 : 0)
    ),
    assembly: round1(
      50 +
        clamp(bills.filter((bill) => bill.status === "signed").length * 1.4, -4, 8) +
        (constitution.pressRule.pluralismPenalty > 0 ? -2 : 1)
    ),
    unions: round1(
      42 +
        (averageUnionApproval - 50) * 0.35 +
        Math.min(10, agreements * 2) +
        averageUnionizationBonus(unions)
    ),
  };

  const snapshot = computeOpinionSnapshot({
    countryId: "TER",
    turn: effectiveTurn,
    now,
    nationalApproval: approval?.approvalRating ?? 50,
    previous,
    regions,
    bills,
    events,
    advocacyCount: advocacy.length,
    orgSignals: { support, oppose, totalInfluence },
    media: {
      reports: reports.length,
      editorials: editorials.length,
      outlets: coveredOrgIds.size,
      stancePressure,
      publicBroadcasterShare: totalAudience > 0 ? publicAudience / totalAudience : 0,
    },
    regionalActivity,
    pressRule: constitution.pressRule,
    civilRule: constitution.civilRule,
    institutionalInputs,
  });
  await civilSocietyOpinionSnapshotsCollection<CivilSocietyOpinionSnapshot>(db).updateOne(
    { _id: snapshot._id },
    { $set: snapshot },
    { upsert: true }
  );
  return snapshot;
}

function averageUnionizationBonus(
  unions: Array<{ approval?: number; sectorType?: string }>
): number {
  // Native union density is persisted on sectors, not unions; this small bonus
  // reflects active union presence and is bounded so trust cannot jump.
  return clamp(unions.length * 0.2, -2, 3);
}

export interface CivilSocietyApprovalModifiers {
  nationalByCountry: Map<string, ActiveModifier[]>;
  regionalByState: Map<string, ActiveModifier[]>;
}

/**
 * Bounded approval modifiers built from the persisted civil society snapshot.
 * The native approval snapshot consumes these as one more modifier source and
 * keeps its own positive-net cap, smoothing and history.
 */
export async function loadCivilSocietyApprovalModifiers(
  db: Db,
  turn: number
): Promise<CivilSocietyApprovalModifiers> {
  const nationalByCountry = new Map<string, ActiveModifier[]>();
  const regionalByState = new Map<string, ActiveModifier[]>();
  try {
    const snapshot =
      (await civilSocietyOpinionSnapshotsCollection<CivilSocietyOpinionSnapshot>(db).findOne({
        _id: `TER:${turn}`,
      })) ?? (await loadLatestOpinionSnapshot(db));
    if (!snapshot) return { nationalByCountry, regionalByState };
    const civilTrust = snapshot.national.institutionalTrust.civilSociety;
    const mediaTrust = snapshot.national.institutionalTrust.media;
    const effect = round1(clamp((civilTrust - 50) / 18 + (mediaTrust - 50) / 30, -2, 2));
    if (Math.abs(effect) >= 0.1) {
      nationalByCountry.set("TER", [
        {
          id: "civil_society_climate",
          label: "Civil society and media climate",
          effect,
          marginEffect: 0,
          source: "metric",
          sinceTurn: snapshot.turn,
          detail: `Public trust in civic organizations is ${round1(civilTrust)} and in the media is ${round1(mediaTrust)}. Based on persisted advocacy, events and coverage from turn ${snapshot.turn}.`,
        },
      ]);
    }
    for (const [stateId, region] of Object.entries(snapshot.regions)) {
      const regionalEffect = round1(
        clamp(
          (region.institutionalTrust.civilSociety - civilTrust) / 12 +
            (region.governmentApproval - snapshot.national.governmentApproval) / 10,
          -1.5,
          1.5
        )
      );
      if (Math.abs(regionalEffect) < 0.1) continue;
      regionalByState.set(stateId, [
        {
          id: `civil_society_region_${stateId}`,
          label: "Local civic climate",
          effect: regionalEffect,
          marginEffect: 0,
          source: "metric",
          sinceTurn: snapshot.turn,
          detail: `Local civic trust and activity differ from the national average. ${region.drivers.map((driver) => `${driver.label}: ${driver.effect >= 0 ? "+" : ""}${round2(driver.effect)}`).join("; ")}.`,
        },
      ]);
    }
  } catch {
    return { nationalByCountry, regionalByState };
  }
  return { nationalByCountry, regionalByState };
}

export function opinionDriverSummary(snapshot: CivilSocietyOpinionSnapshot): string {
  return snapshot.drivers
    .map((driver) => `${driver.label} ${driver.effect >= 0 ? "+" : ""}${driver.effect.toFixed(2)}`)
    .join("; ");
}

export function organizationPublicSupportScore(org: CivilSocietyOrganization): number {
  return round1(clamp(50 + Math.log10(organizationConstituentWeight(org) + 10) * 12, 0, 100));
}
