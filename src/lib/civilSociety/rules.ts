import type { CorporateSector } from "@/lib/db/types/corporation";
import type {
  CivilSocietyCivicEvent,
  CivilSocietyOpinionDriver,
  CivilSocietyOpinionSnapshot,
  CivilSocietyOrganization,
  CivilSocietySentiment,
} from "@/lib/db/types/civilSociety";
import type {
  TerenaCivilSocietyRule,
  TerenaPressRule,
} from "@/lib/countries/ter/rules/civilSocietyConstitution";
import { CIVIL_SOCIETY_GROUPS, CANONICAL_ISSUE_IDS } from "./canonical";

export const CIVIL_SOCIETY_MAX_CAPACITY = 100;
export const CIVIL_SOCIETY_RESTRICTION_RELIEF_TURNS = 12;
export const CIVIL_SOCIETY_EVENT_CAPACITY_COST: Record<CivilSocietyCivicEvent["kind"], number> = {
  petition: 12,
  campaign: 22,
  meeting: 8,
  demonstration: 26,
  protest: 32,
};
export const CIVIL_SOCIETY_EVENT_MIN_DURATION: Record<CivilSocietyCivicEvent["kind"], number> = {
  petition: 2,
  campaign: 3,
  meeting: 1,
  demonstration: 2,
  protest: 2,
};
export const CIVIL_SOCIETY_EVENT_MAX_DURATION: Record<CivilSocietyCivicEvent["kind"], number> = {
  petition: 6,
  campaign: 8,
  meeting: 2,
  demonstration: 5,
  protest: 6,
};

/** A court-invalidated restriction cannot be reimposed through the same ground while relief holds. */
export function restrictionReliefActive(
  restriction: CivilSocietyOrganization["restriction"] | null,
  turn: number
): boolean {
  if (!restriction || restriction.status !== "lifted") return false;
  if (typeof restriction.liftedTurn !== "number") return false;
  return turn - restriction.liftedTurn < CIVIL_SOCIETY_RESTRICTION_RELIEF_TURNS;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function boundedStep(
  previous: number,
  target: number,
  maxStep: number,
  pull = 0.25
): number {
  const desired = previous + (target - previous) * pull;
  return round1(previous + clamp(desired - previous, -maxStep, maxStep));
}

const ISSUE_KEYWORDS: Array<{ issueId: string; pattern: RegExp }> = [
  {
    issueId: "ISS_LABOR",
    pattern: /\b(labou?r|wage|union|collective|bargain|strike|employ|worker)\b/i,
  },
  {
    issueId: "ISS_WELFARE",
    pattern: /\b(health|education|social|welfare|tax|pension|benefit|poor|budget proposal)\b/i,
  },
  { issueId: "ISS_OWNERSHIP", pattern: /\b(ownership|nationali[sz]|state[- ]owned|privat)\b/i },
  {
    issueId: "ISS_TRADE",
    pattern: /\b(trade|tariff|industrial policy|manufactur|export|import)\b/i,
  },
  { issueId: "ISS_HOUSING", pattern: /\b(housing|zoning|rent|land use|tenant)\b/i },
  {
    issueId: "ISS_CLIMATE",
    pattern: /\b(climate|energy|environment|emission|decarbon|fossil|renewable)\b/i,
  },
  {
    issueId: "ISS_LIBERTY",
    pattern: /\b(libert|rights|press|assembly|protest|association|speech)\b/i,
  },
  { issueId: "ISS_IMMIGRATION", pattern: /\b(immigration|migrant|border|integration|asylum)\b/i },
  { issueId: "ISS_POLICING", pattern: /\b(polic|crime|prison|policing|public order)\b/i },
  {
    issueId: "ISS_DECENT",
    pattern: /\b(provinc|municipal|local government|decentral|regional authorit)\b/i,
  },
  { issueId: "ISS_EXEC", pattern: /\b(executive|presidential power|emergency power|decree)\b/i },
  {
    issueId: "ISS_REFORM",
    pattern: /\b(reform|electoral|ethics|transparency|corruption|campaign finance)\b/i,
  },
  { issueId: "ISS_CONCORD", pattern: /\b(concord|treaty|alliance|integration)\b/i },
  { issueId: "ISS_VASKARA", pattern: /\b(vaskara|sanction|d[eé]tente)\b/i },
  { issueId: "ISS_DEFENSE", pattern: /\b(defen[cs]e|military|army|navy|readiness)\b/i },
  { issueId: "ISS_COURTS", pattern: /\b(court|judicial|justice|judge|constitution)\b/i },
];

export function inferIssueIdsFromBill(bill: {
  title?: string;
  summary?: string;
  issueIds?: string[];
  categories?: string[];
  legislationTypeId?: string;
  policyDomain?: string;
}): string[] {
  const explicit = [...(bill.issueIds ?? []), ...(bill.categories ?? [])].filter((value) =>
    (CANONICAL_ISSUE_IDS as readonly string[]).includes(value)
  );
  if (explicit.length > 0) return [...new Set(explicit)];
  const text = `${bill.title ?? ""} ${bill.summary ?? ""} ${bill.legislationTypeId ?? ""} ${bill.policyDomain ?? ""}`;
  const hits = ISSUE_KEYWORDS.filter((row) => row.pattern.test(text)).map((row) => row.issueId);
  return [...new Set(hits)].slice(0, 3);
}

/**
 * Direction of a bill on the canonical issue scale. Explicit fields win; when
 * the record has no usable direction the bill is treated as conditional, not
 * automatically supported.
 */
export function inferBillDirection(bill: {
  title?: string;
  summary?: string;
  policyOptionIndex?: number;
  direction?: number;
  issueIds?: string[];
}): number {
  if (typeof bill.direction === "number" && Number.isFinite(bill.direction)) {
    return clamp(bill.direction, -1, 1);
  }
  const text = `${bill.title ?? ""} ${bill.summary ?? ""}`;
  if (
    /\b(repeal\w*|abolish\w*|ban\w*|restrict\w*|cut\w*|reduce\w*|lower\w*|rollback\w*|limit\w*)\b/i.test(
      text
    )
  ) {
    return -0.5;
  }
  if (
    /\b(expand\w*|increas\w*|fund\w*|establish\w*|invest\w*|protect\w*|guarantee\w*|rais\w*|build\w*)\b/i.test(
      text
    )
  ) {
    return 0.5;
  }
  if (typeof bill.policyOptionIndex === "number" && Number.isFinite(bill.policyOptionIndex)) {
    return bill.policyOptionIndex > 0 ? 0.4 : bill.policyOptionIndex < 0 ? -0.4 : 0;
  }
  return 0;
}

export function evaluateOrgBillStance(
  org: Pick<CivilSocietyOrganization, "priorities" | "issueIds">,
  bill: {
    title?: string;
    summary?: string;
    issueIds?: string[];
    categories?: string[];
    legislationTypeId?: string;
    policyDomain?: string;
    policyOptionIndex?: number;
    direction?: number;
  }
): { issueIds: string[]; score: number; stance: "support" | "oppose" | "conditional" } {
  const issues = inferIssueIdsFromBill(bill);
  if (issues.length === 0) return { issueIds: [], score: 0, stance: "conditional" };
  const priority = org.priorities.length
    ? org.priorities
    : org.issueIds.map((issueId) => ({ issueId, salience: 50, direction: 0 }));
  const direction = inferBillDirection(bill);
  let weighted = 0;
  let total = 0;
  let matched = 0;
  for (const issueId of issues) {
    const row = priority.find((entry) => entry.issueId === issueId);
    if (!row) continue;
    matched += 1;
    if (direction === 0 || row.direction === 0) continue;
    const sign = Math.sign(row.direction) * Math.sign(direction);
    weighted += sign * row.salience * Math.min(1, Math.abs(row.direction) + 0.25);
    total += row.salience;
  }
  if (matched === 0 || total === 0) {
    return { issueIds: issues, score: 0, stance: "conditional" };
  }
  if (direction === 0) return { issueIds: issues, score: 0, stance: "conditional" };
  const score = round2(weighted / total);
  return {
    issueIds: issues,
    score,
    stance: score > 0.15 ? "support" : score < -0.15 ? "oppose" : "conditional",
  };
}

export function organizationConstituentWeight(org: CivilSocietyOrganization): number {
  return Math.max(1, org.baseConstituents + org.explicitMemberCount * 500);
}

export function organizationInfluenceScore(
  org: CivilSocietyOrganization,
  pressRule: TerenaPressRule,
  governingLean: number
): number {
  const constituent = Math.log10(organizationConstituentWeight(org) + 10) / 7;
  const capacity = org.capacity / 100;
  const base = clamp(0.25 + constituent * 0.45 + capacity * 0.3, 0, 1.4);
  if (org.category !== "media" || !org.mediaProfile) return base;
  const reach = mediaReachMultiplier(org.mediaProfile, pressRule, governingLean);
  return clamp(base * reach, 0, 1.8);
}

export function mediaReachMultiplier(
  profile: NonNullable<CivilSocietyOrganization["mediaProfile"]>,
  pressRule: TerenaPressRule,
  governingLean: number
): number {
  let multiplier = 1;
  if (profile.licenseStatus === "public_charter") {
    multiplier *= pressRule.publicBroadcasterReachMultiplier;
  }
  const aligned = Math.abs(profile.editorialStance - governingLean) <= 0.45;
  multiplier *= aligned
    ? pressRule.alignedOutletReachMultiplier
    : pressRule.criticalOutletReachMultiplier;
  if (pressRule.mode === "licensed_press" && profile.licenseStatus === "restricted") {
    multiplier *= 0.45;
  }
  return clamp(multiplier, 0.2, 2);
}

export function mediaInfluenceWeight(
  profile: NonNullable<CivilSocietyOrganization["mediaProfile"]>,
  pressRule: TerenaPressRule,
  governingLean: number
): number {
  const audience = Math.log10(Math.max(1, profile.audienceSize)) / 7;
  const credibility = clamp(profile.credibility / 100, 0, 1);
  const saturation = 1 + Math.log10(1 + Math.max(0, profile.reportsPerTurn));
  return clamp(
    audience *
      credibility *
      mediaReachMultiplier(profile, pressRule, governingLean) *
      saturation *
      2.2,
    0,
    1.6
  );
}

export function organizationCapacityTarget(
  org: CivilSocietyOrganization,
  civilRule: TerenaCivilSocietyRule,
  explicitParticipation = 0
): number {
  const base =
    18 +
    Math.log10(organizationConstituentWeight(org) + 50) * 8 +
    Math.min(22, org.explicitMemberCount * 3) +
    Math.min(20, explicitParticipation * 2);
  return clamp(round1(base + civilRule.organizingCapacityBonus), 8, CIVIL_SOCIETY_MAX_CAPACITY);
}

export function nextCapacity(
  org: Pick<CivilSocietyOrganization, "capacity">,
  target: number,
  activeRestriction = false
): number {
  if (activeRestriction) return round1(clamp(org.capacity * 0.75, 0, CIVIL_SOCIETY_MAX_CAPACITY));
  return round1(
    clamp(org.capacity + (target - org.capacity) * 0.35, 0, CIVIL_SOCIETY_MAX_CAPACITY)
  );
}

export interface OpinionMacroInput {
  regionId: string;
  gdpGrowth: number;
  unemploymentRate: number;
  medianIncome: number;
  costOfLivingTrend: number;
  povertyRate: number;
  population: number;
}

export interface OpinionComputationInput {
  countryId: "TER";
  turn: number;
  now: Date;
  nationalApproval: number;
  previous?: CivilSocietyOpinionSnapshot | null;
  regions: OpinionMacroInput[];
  bills: Array<{
    id: string;
    title: string;
    status: string;
    issueIds: string[];
    direction: number;
    turn: number;
  }>;
  events: CivilSocietyCivicEvent[];
  advocacyCount: number;
  orgSignals: { support: number; oppose: number; totalInfluence: number };
  media: {
    reports: number;
    editorials: number;
    outlets: number;
    stancePressure: number;
    publicBroadcasterShare: number;
  };
  regionalActivity: Record<string, { events: number; participants: number; media: number }>;
  pressRule: TerenaPressRule;
  civilRule: TerenaCivilSocietyRule;
  institutionalInputs: {
    courts: number;
    assembly: number;
    unions: number;
  };
}

function emptySentiment(approval: number): CivilSocietySentiment {
  return {
    governmentApproval: approval,
    institutionalTrust: {
      courts: 50,
      assembly: 50,
      executive: 50,
      media: 50,
      unions: 50,
      civilSociety: 50,
    },
    issueSalience: Object.fromEntries(CANONICAL_ISSUE_IDS.map((issueId) => [issueId, 25])),
    confidence: 45,
  };
}

function macroDelta(macro: OpinionMacroInput, national?: OpinionMacroInput): number {
  const ref = national ?? macro;
  const growth = clamp(macro.gdpGrowth * 0.12, -1.8, 1.8);
  const unemployment = clamp(-(macro.unemploymentRate - ref.unemploymentRate) * 0.08, -1.4, 1.4);
  const cost = clamp(-macro.costOfLivingTrend * 0.12, -1.2, 1.2);
  const poverty = clamp(-(macro.povertyRate - ref.povertyRate) * 0.05, -1, 1);
  return round2(growth + unemployment + cost + poverty);
}

function applySentimentDrivers(
  previous: CivilSocietySentiment,
  input: {
    approvalDrivers: CivilSocietyOpinionDriver[];
    trustTargets: Record<keyof CivilSocietySentiment["institutionalTrust"], number>;
    salienceDeltas: Record<string, number>;
    confidenceTarget: number;
    maxApprovalStep: number;
    maxTrustStep: number;
  }
): CivilSocietySentiment {
  const approvalDelta = clamp(
    input.approvalDrivers.reduce((sum, driver) => sum + driver.effect, 0),
    -input.maxApprovalStep,
    input.maxApprovalStep
  );
  const governmentApproval = round1(clamp(previous.governmentApproval + approvalDelta, 5, 95));
  const institutionalTrust = { ...previous.institutionalTrust };
  for (const key of Object.keys(institutionalTrust) as Array<
    keyof CivilSocietySentiment["institutionalTrust"]
  >) {
    institutionalTrust[key] = boundedStep(
      previous.institutionalTrust[key],
      input.trustTargets[key],
      input.maxTrustStep,
      0.18
    );
  }
  const issueSalience: Record<string, number> = {};
  for (const issueId of CANONICAL_ISSUE_IDS) {
    const prior = previous.issueSalience[issueId] ?? 25;
    const decayed = prior + (25 - prior) * 0.08;
    const next = decayed + (input.salienceDeltas[issueId] ?? 0);
    issueSalience[issueId] = round1(clamp(next, 5, 95));
  }
  const confidence = round1(
    clamp(previous.confidence + (input.confidenceTarget - previous.confidence) * 0.25, 10, 90)
  );
  return { governmentApproval, institutionalTrust, issueSalience, confidence };
}

export function computeOpinionSnapshot(
  input: OpinionComputationInput
): CivilSocietyOpinionSnapshot {
  const population = input.regions.reduce((sum, region) => sum + Math.max(0, region.population), 0);
  const nationalMacro: OpinionMacroInput =
    population > 0
      ? {
          regionId: "TER",
          gdpGrowth:
            input.regions.reduce((sum, r) => sum + r.gdpGrowth * r.population, 0) / population,
          unemploymentRate:
            input.regions.reduce((sum, r) => sum + r.unemploymentRate * r.population, 0) /
            population,
          medianIncome:
            input.regions.reduce((sum, r) => sum + r.medianIncome * r.population, 0) / population,
          costOfLivingTrend:
            input.regions.reduce((sum, r) => sum + r.costOfLivingTrend * r.population, 0) /
            population,
          povertyRate:
            input.regions.reduce((sum, r) => sum + r.povertyRate * r.population, 0) / population,
          population,
        }
      : {
          regionId: "TER",
          gdpGrowth: 0,
          unemploymentRate: 7,
          medianIncome: 0,
          costOfLivingTrend: 0,
          povertyRate: 20,
          population: 1,
        };
  const baseline = input.previous?.national ?? emptySentiment(input.nationalApproval);
  const macroEffect = round2(macroDelta(nationalMacro) * 0.55);
  const civicEffect = round2(
    clamp(
      (input.orgSignals.totalInfluence > 0
        ? (input.orgSignals.support - input.orgSignals.oppose) / input.orgSignals.totalInfluence
        : 0) * 0.9,
      -0.9,
      0.9
    )
  );
  const mediaEffect = round2(clamp(input.media.stancePressure * 0.35, -0.6, 0.6));
  const eventRecencyWeight = (event: CivilSocietyCivicEvent): number => {
    const endedAt = event.endTurn ?? event.createdTurn ?? input.turn;
    const age = Math.max(0, input.turn - endedAt);
    return clamp(1 - age / 12, 0, 1);
  };
  const eventEffect = round2(
    clamp(
      input.events
        .filter((event) => event.status === "active" || event.status === "completed")
        .slice(0, 12)
        .reduce(
          (sum, event) => sum + (event.effects?.approvalModifier ?? 0) * eventRecencyWeight(event),
          0
        ),
      -0.8,
      0.8
    )
  );
  const enactedEffect = round2(
    clamp(
      input.bills
        .filter((bill) => bill.status === "signed")
        .slice(0, 10)
        .reduce((sum, bill) => sum + bill.direction * 0.12, 0),
      -0.5,
      0.5
    )
  );
  const approvalDrivers: CivilSocietyOpinionDriver[] = [
    {
      id: "economic_conditions",
      label: "Economic conditions",
      effect: macroEffect,
      detail: "Regional growth, unemployment, prices and poverty are weighted by population.",
    },
    {
      id: "organized_civic_support",
      label: "Organized civic pressure",
      effect: civicEffect,
      detail: "Active organizational advocacy and campaigns, weighted by influence and capped.",
    },
    {
      id: "media_climate",
      label: "Media climate",
      effect: mediaEffect,
      detail:
        "Editorial and reporting coverage weighted by audience and credibility, with saturation limits.",
    },
    {
      id: "civic_mobilization",
      label: "Petitions, campaigns and protests",
      effect: eventEffect,
      detail: "Only persisted events with actual participants contribute to this term.",
    },
    {
      id: "recent_enactment",
      label: "Recent enacted policy",
      effect: enactedEffect,
      detail: "Signed bills contribute a small, bounded signal while they remain recent.",
    },
  ];
  const trustTargets: Record<keyof CivilSocietySentiment["institutionalTrust"], number> = {
    courts: round1(clamp(input.institutionalInputs.courts, 15, 85)),
    assembly: round1(clamp(input.institutionalInputs.assembly, 15, 85)),
    executive: round1(clamp(45 + (input.nationalApproval - 50) * 0.45 + macroEffect, 15, 85)),
    media: round1(clamp(52 + input.media.outlets * 3 - input.pressRule.pluralismPenalty, 10, 90)),
    unions: round1(clamp(input.institutionalInputs.unions, 15, 85)),
    civilSociety: round1(
      clamp(
        48 +
          Math.min(14, input.advocacyCount * 0.8) +
          eventEffect * 8 -
          input.civilRule.organizingCapacityBonus * 0.2,
        10,
        90
      )
    ),
  };
  const salienceDeltas: Record<string, number> = {};
  const bumpSalience = (issueId: string | undefined, amount: number) => {
    if (!issueId || !(CANONICAL_ISSUE_IDS as readonly string[]).includes(issueId)) return;
    salienceDeltas[issueId] = (salienceDeltas[issueId] ?? 0) + amount;
  };
  for (const event of input.events) {
    if (event.status !== "active" && event.status !== "completed") continue;
    const weight = eventRecencyWeight(event);
    if (weight <= 0) continue;
    const participationFactor = clamp(Math.log10(1 + event.actualParticipants) / 4, 0.2, 1.2);
    bumpSalience(
      event.issueId,
      (event.kind === "protest" ? 4.5 : 3) * participationFactor * weight
    );
  }
  for (const bill of input.bills.slice(0, 8)) {
    for (const issueId of bill.issueIds) bumpSalience(issueId, 1.2);
  }
  const mediaIssueFactor = Math.min(3, input.media.reports * 0.25 + input.media.editorials * 0.3);
  if (mediaIssueFactor > 0) {
    for (const issueId of ["ISS_LABOR", "ISS_WELFARE", "ISS_TRADE", "ISS_CIVIC"]) {
      if ((CANONICAL_ISSUE_IDS as readonly string[]).includes(issueId)) {
        bumpSalience(issueId, mediaIssueFactor * 0.4);
      }
    }
  }
  const national = applySentimentDrivers(baseline, {
    approvalDrivers,
    trustTargets,
    salienceDeltas,
    confidenceTarget: round1(
      clamp(
        35 + input.media.outlets * 6 + input.advocacyCount * 1.5 - input.pressRule.pluralismPenalty,
        15,
        85
      )
    ),
    maxApprovalStep: 0.8,
    maxTrustStep: 1,
  });

  const regions: CivilSocietyOpinionSnapshot["regions"] = {};
  for (const region of input.regions) {
    const prev = input.previous?.regions?.[region.regionId] ?? baseline;
    const activity = input.regionalActivity[region.regionId] ?? {
      events: 0,
      participants: 0,
      media: 0,
    };
    const localDelta = round2(macroDelta(region, nationalMacro) * 0.7);
    const localDrivers: CivilSocietyOpinionDriver[] = [
      {
        id: `region_${region.regionId}_economy`,
        label: "Regional economic conditions",
        effect: localDelta,
        detail: "Growth, unemployment, prices and poverty relative to the national average.",
      },
      {
        id: `region_${region.regionId}_civic`,
        label: "Local civic activity",
        effect: round2(
          clamp(activity.events * 0.12 + Math.log10(1 + activity.participants) * 0.08, -0.2, 0.4)
        ),
        detail: `${activity.events} active or completed civic events and ${activity.participants} participants in this region.`,
      },
      {
        id: `region_${region.regionId}_media`,
        label: "Local media coverage",
        effect: round2(clamp(activity.media * 0.08, -0.2, 0.3)),
        detail: `${activity.media} outlet stories reached this region.`,
      },
    ];
    const sentiment = applySentimentDrivers(
      { ...prev, governmentApproval: clamp(prev.governmentApproval, 5, 95) },
      {
        approvalDrivers: localDrivers,
        trustTargets: {
          courts: round1((trustTargets.courts + prev.institutionalTrust.courts) / 2),
          assembly: round1((trustTargets.assembly + prev.institutionalTrust.assembly) / 2),
          executive: round1(clamp(prev.institutionalTrust.executive + localDelta * 1.2, 10, 90)),
          media: trustTargets.media,
          unions: round1((trustTargets.unions + prev.institutionalTrust.unions) / 2),
          civilSociety: round1(clamp(trustTargets.civilSociety + activity.events * 1.2, 10, 90)),
        },
        salienceDeltas: {
          ...Object.fromEntries(
            Object.entries(prev.issueSalience).map(([issueId, value]) => [
              issueId,
              round1((value - 25) * 0.6),
            ])
          ),
          ...Object.fromEntries(
            Object.entries(salienceDeltas).map(([issueId, value]) => [issueId, value * 0.4])
          ),
          ...(activity.events > 0 && input.events[0]?.issueId
            ? { [input.events[0].issueId!]: 1.5 * Math.min(3, activity.events) }
            : {}),
        },
        confidenceTarget: round1(clamp(national.confidence - 5 + activity.events * 2, 10, 85)),
        maxApprovalStep: 0.8,
        maxTrustStep: 1,
      }
    );
    regions[region.regionId] = { ...sentiment, drivers: localDrivers };
  }

  const groups: CivilSocietyOpinionSnapshot["groups"] = {};
  for (const group of CIVIL_SOCIETY_GROUPS) {
    const prev = input.previous?.groups?.[group.id] ?? baseline;
    const issueSignal = group.issues.reduce((sum, issueId) => {
      const pressure = (national.issueSalience[issueId] ?? 25) - 25;
      return sum + pressure * 0.012;
    }, 0);
    const groupDrivers: CivilSocietyOpinionDriver[] = [
      {
        id: `group_${group.id}_issues`,
        label: `${group.name} priorities`,
        effect: round2(clamp(issueSignal, -0.55, 0.55)),
        detail: `Weighted salience across ${group.issues.join(", ")}.`,
      },
      {
        id: `group_${group.id}_economic`,
        label: "Household and business conditions",
        effect: round2(
          clamp(
            macroEffect *
              (group.id === "industry_employers"
                ? 1.1
                : group.id === "industrial_workers" || group.id === "retail_service"
                  ? -0.8
                  : 0.5),
            -0.5,
            0.5
          )
        ),
        detail: "Group-specific sensitivity to growth, prices and employment.",
      },
    ];
    const sentiment = applySentimentDrivers(prev, {
      approvalDrivers: groupDrivers,
      trustTargets: {
        courts: round1(
          clamp(trustTargets.courts + (group.id === "civic_advocates" ? 4 : 0), 10, 90)
        ),
        assembly: round1(
          clamp(trustTargets.assembly + (group.id === "urban_professionals" ? 3 : 0), 10, 90)
        ),
        executive: round1(
          clamp(trustTargets.executive + (group.id === "industry_employers" ? 3 : 0), 10, 90)
        ),
        media: trustTargets.media,
        unions:
          group.id === "industrial_workers" || group.id === "public_workers"
            ? round1(clamp(trustTargets.unions + 6, 10, 90))
            : trustTargets.unions,
        civilSociety: trustTargets.civilSociety,
      },
      salienceDeltas: Object.fromEntries(
        Object.entries(salienceDeltas).map(([issueId, value]) => [issueId, value * 0.5])
      ),
      confidenceTarget: national.confidence,
      maxApprovalStep: 0.7,
      maxTrustStep: 0.9,
    });
    groups[group.id] = {
      ...sentiment,
      name: group.name,
      weight: group.weight,
      topIssues: [...group.issues].slice(0, 3),
    };
  }

  const priorApproval = input.previous?.national.governmentApproval ?? input.nationalApproval;
  const participants = input.events.reduce(
    (sum, event) =>
      sum +
      (event.status === "active" || event.status === "completed" ? event.actualParticipants : 0),
    0
  );
  const disagreement =
    input.orgSignals.totalInfluence > 0
      ? Math.min(
          1,
          Math.abs(input.orgSignals.support - input.orgSignals.oppose) /
            input.orgSignals.totalInfluence
        )
      : 0;
  const uncertainty = round1(
    clamp(
      38 -
        input.media.outlets * 4 -
        Math.min(10, input.advocacyCount * 0.5) +
        disagreement * 12 +
        input.pressRule.pluralismPenalty,
      10,
      70
    )
  );
  return {
    _id: `${input.countryId}:${input.turn}`,
    countryId: input.countryId,
    turn: input.turn,
    national,
    regions,
    groups,
    drivers: approvalDrivers,
    mediaCoverage: {
      reports: input.media.reports,
      editorials: input.media.editorials,
      outlets: input.media.outlets,
      pressFreedomNote: input.pressRule.note,
    },
    civilSocietyActivity: {
      advocacy: input.advocacyCount,
      activeEvents: input.events.filter((event) => event.status === "active").length,
      participants,
    },
    uncertainty,
    prevDelta: { governmentApproval: round1(national.governmentApproval - priorApproval) },
    computedAt: input.now,
  };
}

export function summarizeOrgSectorConditions(
  org: Pick<CivilSocietyOrganization, "linkedSectorTypes">,
  sectors: Pick<CorporateSector, "sectorType" | "profitMargin" | "wageLevel" | "unionization">[]
): { averageMargin: number; averageWage: number; averageUnionization: number; count: number } {
  const scoped = sectors.filter((sector) => org.linkedSectorTypes.includes(sector.sectorType));
  if (scoped.length === 0) {
    return { averageMargin: 0, averageWage: 1, averageUnionization: 0, count: 0 };
  }
  const avg = (read: (row: (typeof scoped)[number]) => number) =>
    scoped.reduce((sum, row) => sum + read(row), 0) / scoped.length;
  return {
    averageMargin: round1(avg((row) => row.profitMargin ?? 10)),
    averageWage: round2(avg((row) => row.wageLevel ?? 1)),
    averageUnionization: round1(avg((row) => row.unionization ?? 0)),
    count: scoped.length,
  };
}
