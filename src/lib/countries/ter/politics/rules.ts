/**
 * Portable rules for Terena party and faction politics.
 *
 * Plain data in, plain data out. No database, wall clock, environment or
 * randomness. Platform positions run from -1 to 1. Positive positions follow
 * the canonical issue wording in `terena_issues.json` (for example high
 * labour power, high welfare, rapid decarbonization, open immigration,
 * stronger civil liberties, provincial autonomy).
 */
import issuesData from "../data/terena_issues.json";
import platformData from "../data/terena_party_platforms.json";
import partiesData from "../data/terena_parties.json";
import { terenaNominationRule } from "../rules/nomination";

export type PlatformPositions = Record<string, number>;

export interface CanonicalIssue {
  id: string;
  name: string;
  dimension: string;
  low: string;
  high: string;
  description: string;
}

const ISSUE_DESCRIPTIONS: Record<string, string> = {
  ISS_LABOR: "Rules on unions, bargaining and workplace power.",
  ISS_WELFARE: "Taxes, transfers and the breadth of public services.",
  ISS_OWNERSHIP: "How far the state should own or direct strategic industries.",
  ISS_TRADE: "Open markets versus industrial protection and strategic trade policy.",
  ISS_HOUSING: "Housing supply, land use and affordability.",
  ISS_CLIMATE: "Energy transition speed and climate investment.",
  ISS_LIBERTY: "Civil liberties against state discretion and public order powers.",
  ISS_IMMIGRATION: "Immigration levels, enforcement and integration.",
  ISS_POLICING: "Crime response, policing intensity and criminal justice priorities.",
  ISS_DECENT: "How much authority rests with provinces versus the centre.",
  ISS_EXEC: "Presidential discretion versus legislative checks.",
  ISS_REFORM: "Electoral rules, ethics rules and institutional transparency.",
  ISS_CONCORD: "Depth of alignment with the Democratic Concord.",
  ISS_VASKARA: "Policy toward Vaskara, from detente to deterrence.",
  ISS_DEFENSE: "Defence spending and military readiness.",
  ISS_COURTS: "Judicial independence and the politicisation of the Court.",
};

export const CANON_ISSUES: CanonicalIssue[] = issuesData.issues.map((issue) => ({
  ...issue,
  description: ISSUE_DESCRIPTIONS[issue.id] ?? issue.name,
}));

export const CANON_ISSUE_IDS: string[] = CANON_ISSUES.map((issue) => issue.id);
const ISSUE_ID_SET = new Set(CANON_ISSUE_IDS);

/** Native two-axis projection: negative economic is left, negative social is progressive. */
const ECONOMIC_LEFT_ISSUES = [
  "ISS_LABOR",
  "ISS_WELFARE",
  "ISS_OWNERSHIP",
  "ISS_TRADE",
  "ISS_HOUSING",
  "ISS_CLIMATE",
] as const;

const SOCIAL_PROGRESSIVE_ISSUES: Array<{ id: string; sign: number }> = [
  { id: "ISS_LIBERTY", sign: 1 },
  { id: "ISS_IMMIGRATION", sign: 1 },
  { id: "ISS_POLICING", sign: -1 },
];

const PARTY_PLATFORMS = platformData.parties as Record<string, PlatformPositions>;
const FACTION_PLATFORMS = platformData.factions as Record<
  string,
  { base: string; overrides: PlatformPositions }
>;

export const TERENA_PARTY_IDS = Object.keys(PARTY_PLATFORMS);

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function roundPlatformValue(value: number): number {
  return Math.round(clamp(value, -1, 1) * 100) / 100;
}

function fullPositions(source: PlatformPositions): PlatformPositions {
  const positions: PlatformPositions = {};
  for (const issueId of CANON_ISSUE_IDS)
    positions[issueId] = roundPlatformValue(source[issueId] ?? 0);
  return positions;
}

/** Opening party platform template. Leadership edits persist separately. */
export function canonicalPartyPlatform(partyId: string): PlatformPositions {
  const template = PARTY_PLATFORMS[partyId];
  if (!template) return fullPositions({});
  return fullPositions(template);
}

/** Opening faction platform template (parent party template plus faction divergence). */
export function canonicalFactionPlatform(factionId: string): PlatformPositions {
  const faction = FACTION_PLATFORMS[factionId];
  if (!faction) return fullPositions({});
  const base = canonicalPartyPlatform(faction.base);
  const positions: PlatformPositions = { ...base };
  for (const [issueId, delta] of Object.entries(faction.overrides)) {
    if (!ISSUE_ID_SET.has(issueId)) continue;
    positions[issueId] = roundPlatformValue((positions[issueId] ?? 0) + delta);
  }
  return positions;
}

export function canonicalPartyPlatforms(): Record<string, PlatformPositions> {
  return Object.fromEntries(TERENA_PARTY_IDS.map((id) => [id, canonicalPartyPlatform(id)]));
}

export function isCanonicalIssueId(issueId: string): boolean {
  return ISSUE_ID_SET.has(issueId);
}

export interface PlatformValidation {
  ok: boolean;
  positions?: PlatformPositions;
  error?: string;
  issueId?: string;
}

/**
 * Validate and merge a partial platform update against the current positions.
 * Every submitted key must be a canonical issue and every value must be a
 * finite number in [-1, 1]. Unsubmitted issues keep their current value.
 */
export function mergePlatformUpdate(
  input: unknown,
  current: PlatformPositions
): PlatformValidation {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "positions object required" };
  }
  const next: PlatformPositions = {};
  for (const issueId of CANON_ISSUE_IDS) next[issueId] = roundPlatformValue(current[issueId] ?? 0);
  for (const [issueId, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!ISSUE_ID_SET.has(issueId)) {
      return { ok: false, error: `Unknown issue: ${issueId}`, issueId };
    }
    const value = typeof raw === "number" ? raw : Number(raw);
    if (raw === null || raw === "" || !Number.isFinite(value) || value < -1 || value > 1) {
      return { ok: false, error: `Position for ${issueId} must be between -1 and 1`, issueId };
    }
    next[issueId] = roundPlatformValue(value);
  }
  return { ok: true, positions: next };
}

/**
 * Project a 16-issue platform onto the native economic/social axes (-5..5).
 * Native negative economic is the left; native negative social is progressive.
 */
export function platformAxisVector(positions: PlatformPositions): {
  economic: number;
  social: number;
} {
  const leftTotal = ECONOMIC_LEFT_ISSUES.reduce(
    (sum, issueId) => sum + (positions[issueId] ?? 0),
    0
  );
  const economicLeft = leftTotal / ECONOMIC_LEFT_ISSUES.length;
  const progressiveTotal = SOCIAL_PROGRESSIVE_ISSUES.reduce(
    (sum, issue) => sum + (positions[issue.id] ?? 0) * issue.sign,
    0
  );
  const socialProgressive = progressiveTotal / SOCIAL_PROGRESSIVE_ISSUES.length;
  return {
    economic: clamp(-5 * economicLeft, -5, 5),
    social: clamp(-5 * socialProgressive, -5, 5),
  };
}

export interface BillSignal {
  /** Native-axis policy vector when the bill carries one. */
  axis?: { economic: number; social: number };
  /** Direct issue signal for bills without a vector (for example tariffs). */
  issue?: { issueId: string; direction: number };
}

export interface PlatformStance {
  stance: "support" | "oppose" | "neutral";
  /** Alignment from -1 (fully opposed) to 1 (fully aligned). */
  alignment: number;
  strength: number;
}

const STANCE_THRESHOLD = 0.12;

function stanceFromAlignment(alignment: number): PlatformStance {
  const bounded = clamp(alignment, -1, 1);
  const stance =
    bounded > STANCE_THRESHOLD ? "support" : bounded < -STANCE_THRESHOLD ? "oppose" : "neutral";
  return {
    stance,
    alignment: Math.round(bounded * 100) / 100,
    strength: Math.round(Math.abs(bounded) * 100) / 100,
  };
}

/** How a platform regards a bill signal. Neutral when the signal is unclear. */
export function platformStance(positions: PlatformPositions, signal: BillSignal): PlatformStance {
  if (signal.issue) {
    if (!ISSUE_ID_SET.has(signal.issue.issueId)) return stanceFromAlignment(0);
    const direction = signal.issue.direction >= 0 ? 1 : -1;
    const value = (positions[signal.issue.issueId] ?? 0) * direction;
    return stanceFromAlignment(value);
  }
  if (!signal.axis) return stanceFromAlignment(0);
  const platform = platformAxisVector(positions);
  const platformMagnitude = Math.hypot(platform.economic, platform.social);
  const billMagnitude = Math.hypot(signal.axis.economic, signal.axis.social);
  if (platformMagnitude < 0.01 || billMagnitude < 0.01) return stanceFromAlignment(0);
  const dot =
    (platform.economic * signal.axis.economic + platform.social * signal.axis.social) /
    (platformMagnitude * billMagnitude);
  return stanceFromAlignment(dot);
}

/** Compatibility between the platform and a politician's two-axis positions (-5..5). */
export function platformPoliticianCompatibility(
  positions: PlatformPositions,
  policies: { economic?: number; social?: number }
): number {
  const platform = platformAxisVector(positions);
  const platformMagnitude = Math.hypot(platform.economic, platform.social);
  const personEconomic = clamp(policies.economic ?? 0, -5, 5);
  const personSocial = clamp(policies.social ?? 0, -5, 5);
  const personMagnitude = Math.hypot(personEconomic, personSocial);
  if (platformMagnitude < 0.01 || personMagnitude < 0.01) return 0;
  const dot =
    (platform.economic * personEconomic + platform.social * personSocial) /
    (platformMagnitude * personMagnitude);
  return Math.round(clamp(dot, -1, 1) * 100) / 100;
}

/** Compatibility between two politicians' two-axis positions (-5..5), -1..1. */
export function politicianCompatibility(
  a: { economic?: number; social?: number },
  b: { economic?: number; social?: number }
): number {
  const ax = clamp(a.economic ?? 0, -5, 5);
  const ay = clamp(a.social ?? 0, -5, 5);
  const bx = clamp(b.economic ?? 0, -5, 5);
  const by = clamp(b.social ?? 0, -5, 5);
  const am = Math.hypot(ax, ay);
  const bm = Math.hypot(bx, by);
  if (am < 0.01 || bm < 0.01) return 0;
  return Math.round(clamp((ax * bx + ay * by) / (am * bm), -1, 1) * 100) / 100;
}

/** Compatibility between two platforms, 0 (opposite) to 100 (identical). */
export function platformAgreement(a: PlatformPositions, b: PlatformPositions): number {
  let total = 0;
  for (const issueId of CANON_ISSUE_IDS) {
    total += Math.abs((a[issueId] ?? 0) - (b[issueId] ?? 0));
  }
  const meanDistance = total / CANON_ISSUE_IDS.length / 2;
  return Math.round(clamp(1 - meanDistance, 0, 1) * 100);
}

export interface PolicyOptionLike {
  id?: string;
  economic?: number;
  social?: number;
  effectDirection?: number;
}

export interface ProvisionLike {
  type?: string;
  legislationTypeId?: string;
  policyOptionId?: string;
  effectDirection?: number;
  economic?: number;
  social?: number;
  action?: string;
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Derive a bill signal from the bill's primary policy provision. Returns null
 * when the bill has no clear ideological direction, so recommendations stay
 * neutral rather than guessing.
 */
export function billSignalFromProvision(
  provisions: ProvisionLike[] | undefined,
  options: PolicyOptionLike[] | undefined,
  optionsByTypeId?: Record<string, PolicyOptionLike[] | undefined>
): BillSignal | null {
  for (const provision of provisions ?? []) {
    const type = provision.type;
    if (type && type !== "policy") {
      if (type === "tariff") return { issue: { issueId: "ISS_TRADE", direction: 1 } };
      if (type === "nationalize") return { issue: { issueId: "ISS_OWNERSHIP", direction: 1 } };
      continue;
    }
    if (finite(provision.economic) && finite(provision.social)) {
      if (provision.economic !== 0 || provision.social !== 0) {
        return { axis: { economic: provision.economic, social: provision.social } };
      }
    }
    const scoped = scopedOptions(provision, options, optionsByTypeId);
    const option = proposalOption(provision, scoped);
    if (option && finite(option.economic) && finite(option.social)) {
      if (option.economic !== 0 || option.social !== 0) {
        return { axis: { economic: option.economic, social: option.social } };
      }
    }
    const sameDirection = scoped.filter(
      (candidate) =>
        candidate.effectDirection === provision.effectDirection &&
        finite(candidate.economic) &&
        finite(candidate.social) &&
        (candidate.economic !== 0 || candidate.social !== 0)
    );
    if (sameDirection.length > 0) {
      return {
        axis: {
          economic:
            sameDirection.reduce((sum, candidate) => sum + (candidate.economic ?? 0), 0) /
            sameDirection.length,
          social:
            sameDirection.reduce((sum, candidate) => sum + (candidate.social ?? 0), 0) /
            sameDirection.length,
        },
      };
    }
  }
  return null;
}

function scopedOptions(
  provision: ProvisionLike,
  options: PolicyOptionLike[] | undefined,
  optionsByTypeId?: Record<string, PolicyOptionLike[] | undefined>
): PolicyOptionLike[] {
  if (provision.legislationTypeId && optionsByTypeId?.[provision.legislationTypeId]) {
    return optionsByTypeId[provision.legislationTypeId]!;
  }
  return options ?? [];
}

function proposalOption(
  provision: ProvisionLike,
  options: PolicyOptionLike[] | undefined
): PolicyOptionLike | null {
  if (!provision.policyOptionId) return null;
  return (options ?? []).find((option) => option.id === provision.policyOptionId) ?? null;
}

function compliance(loyalty: number, stubbornness: number): number {
  return (loyalty / 100) * 0.7 + (1 - stubbornness / 100) * 0.3;
}

export interface NpcRecommendationInput {
  policies: { economic?: number; social?: number };
  partyPlatform: PlatformPositions | null | undefined;
  factionPlatform?: PlatformPositions | null;
  signal: BillSignal | null;
  loyalty: number;
  stubbornness: number;
}

export interface NpcRecommendationResult {
  partyStance: PlatformStance;
  factionStance: PlatformStance | null;
  /** Signed addition to the NPP's whip force, bounded so it cannot dictate a vote. */
  force: number;
}

/**
 * Bounded NPC response to party and faction recommendations. The force rises
 * with loyalty and with how close the politician is to the recommending
 * platform, and stays small enough for ideology, district and donors to
 * override it.
 */
export function npcRecommendationForce(input: NpcRecommendationInput): NpcRecommendationResult {
  const neutral: PlatformStance = { stance: "neutral", alignment: 0, strength: 0 };
  if (!input.signal) {
    return { partyStance: neutral, factionStance: null, force: 0 };
  }
  const complianceWeight = clamp(compliance(input.loyalty, input.stubbornness), 0, 1);
  const partyStance = input.partyPlatform
    ? platformStance(input.partyPlatform, input.signal)
    : neutral;
  const factionStance = input.factionPlatform
    ? platformStance(input.factionPlatform, input.signal)
    : null;

  let force = 0;
  for (const [stance, platform, weight] of [
    [partyStance, input.partyPlatform, 0.55],
    [factionStance, input.factionPlatform, 0.45],
  ] as Array<[PlatformStance | null, PlatformPositions | null | undefined, number]>) {
    if (!stance || !platform || stance.stance === "neutral") continue;
    const sign = stance.stance === "support" ? 1 : -1;
    const compatibility = Math.max(0, platformPoliticianCompatibility(platform, input.policies));
    const magnitude = 10 * weight + 14 * weight * compatibility * complianceWeight;
    force += sign * magnitude;
  }
  return {
    partyStance,
    factionStance,
    force: Math.round(clamp(force, -18, 18) * 10) / 10,
  };
}

/** How strongly a faction chair or party office amplifies organizational influence. */
export function computeOrganizationInfluence(input: {
  memberCount: number;
  partyMemberCount: number;
  /** Retained for caller compatibility. Influence no longer uses founding shares. */
  canonicalShare?: number | null;
  chairHoldsPartyOffice?: boolean;
  chairHoldsAssemblySeat?: boolean;
}): number {
  const actualShare =
    input.partyMemberCount > 0 ? clamp(input.memberCount / input.partyMemberCount, 0, 1) : 0;
  const leadership = clamp(
    (input.chairHoldsPartyOffice ? 0.6 : 0) + (input.chairHoldsAssemblySeat ? 0.4 : 0),
    0,
    1
  );
  // Current membership and the chair's institutional standing decide influence.
  const value = 70 * actualShare + 30 * leadership;
  return Math.round(clamp(value, 0, 100));
}

export interface TerenaPartyRule {
  partyId: string;
  ruleId: string;
  label: string;
  description: string;
  notes: string;
  leadershipElectorate: "members" | "delegates" | "closed_caucus" | "none";
  nominationAuthority: "leader" | "membership_ballot" | "convention" | "self";
  organizationStructure: string;
  leadershipRule: string;
  nominationRule: string;
  memberWeight: number;
  affiliateWeight: number;
  caucusEndorsementThreshold: number | null;
  supporterParticipation: boolean;
  conventionDelegates: boolean;
  provincialDelegateWeighting: boolean;
  directMemberBallot: boolean;
}

const RULE_META: Record<
  string,
  Omit<
    TerenaPartyRule,
    | "partyId"
    | "ruleId"
    | "notes"
    | "memberWeight"
    | "affiliateWeight"
    | "caucusEndorsementThreshold"
  >
> = {
  labour_member_union_rcv: {
    label: "Labour member and union structures",
    description:
      "Member and affiliated-union structures with a reserved union share in party nominations.",
    leadershipElectorate: "members",
    nominationAuthority: "membership_ballot",
    organizationStructure:
      "Affiliated unions and constituency branches share organizing work and hold a reserved delegate share in nominations.",
    leadershipRule:
      "Party members form the leadership electorate in native chair elections. Affiliated unions hold a reserved share in nomination contests. Members may disagree with the leadership.",
    nominationRule:
      "Ranked member ballot with union delegates. Sitting Assembly members are renominated unless displaced.",
    supporterParticipation: false,
    conventionDelegates: false,
    provincialDelegateWeighting: false,
    directMemberBallot: false,
  },
  national_union_closed_rcv: {
    label: "National Union membership and endorsements",
    description:
      "Member and institutional structures with an Assembly caucus endorsement threshold for nominations.",
    leadershipElectorate: "members",
    nominationAuthority: "leader",
    organizationStructure:
      "Constituency associations, an Assembly caucus and the national leadership each hold distinct roles.",
    leadershipRule:
      "Party members vote in the native chair election. The Assembly caucus and senior officers shape endorsements and succession.",
    nominationRule:
      "Candidates first clear an Assembly caucus endorsement threshold, then compete in a closed member ranked ballot.",
    supporterParticipation: false,
    conventionDelegates: false,
    provincialDelegateWeighting: false,
    directMemberBallot: false,
  },
  civic_open_supporter_rcv: {
    label: "Civic Reform supporter participation",
    description: "Supporter participation in Assembly nominations; members elect the leadership.",
    leadershipElectorate: "members",
    nominationAuthority: "membership_ballot",
    organizationStructure:
      "Open supporter registration sits beside the formal party membership and the policy committee.",
    leadershipRule:
      "Party members elect the leadership through the native party ballot. Registered supporters may vote in Assembly nomination contests.",
    nominationRule:
      "Open ranked ballot for registered party supporters. Incumbents are renominated unless challenged.",
    supporterParticipation: true,
    conventionDelegates: false,
    provincialDelegateWeighting: false,
    directMemberBallot: false,
  },
  green_transferable_convention: {
    label: "Green Alliance convention and delegates",
    description:
      "Convention delegates cast transferable ballots for nominations and set party direction.",
    leadershipElectorate: "delegates",
    nominationAuthority: "convention",
    organizationStructure:
      "Regional Green groups elect convention delegates who act as the party's decision-making convention.",
    leadershipRule:
      "Convention delegates decide nominations and set party direction. The chair is elected through the native party ballot. No emergency committee slate fill is allowed.",
    nominationRule:
      "Convention delegates cast transferable ballots. Incomplete multi-seat tickets stand incomplete.",
    supporterParticipation: false,
    conventionDelegates: true,
    provincialDelegateWeighting: false,
    directMemberBallot: false,
  },
  regional_weighted_delegates: {
    label: "Regional League provincial organizations",
    description: "Provincial party organizations send weighted delegates to nomination contests.",
    leadershipElectorate: "delegates",
    nominationAuthority: "convention",
    organizationStructure:
      "Provincial organizations hold the primary authority, weighted by membership and local vote strength with a small-province floor.",
    leadershipRule:
      "Provincial organizations hold primary authority in nominations, and small provinces keep a floor in the delegate count. The chair is elected through the native party ballot.",
    nominationRule:
      "Provincial weighted delegates choose Assembly candidates. Local organizations may fill short slates.",
    supporterParticipation: false,
    conventionDelegates: false,
    provincialDelegateWeighting: true,
    directMemberBallot: false,
  },
  people_direct_member_ballot: {
    label: "People's Movement direct membership",
    description:
      "Direct one-member-one-vote nomination ballots with multi-province endorsement requirements.",
    leadershipElectorate: "members",
    nominationAuthority: "membership_ballot",
    organizationStructure:
      "Direct membership rolls sit under a national committee, without provincial delegate weighting.",
    leadershipRule:
      "Direct membership rolls sit under a national committee. Party members vote in the native chair election; provincial organizations may endorse nominations but do not hold separate delegate votes.",
    nominationRule:
      "Direct member ranked ballot with endorsement requirements from at least four provincial organizations.",
    supporterParticipation: false,
    conventionDelegates: false,
    provincialDelegateWeighting: false,
    directMemberBallot: true,
  },
  independent: {
    label: "Independent",
    description: "Not a membership party. Independent politicians self-nominate.",
    leadershipElectorate: "none",
    nominationAuthority: "self",
    organizationStructure: "No party organization.",
    leadershipRule: "No party leadership.",
    nominationRule: "Candidates qualify under public election law.",
    supporterParticipation: false,
    conventionDelegates: false,
    provincialDelegateWeighting: false,
    directMemberBallot: false,
  },
};

/** Resolve a Terena party rule by canonical id, native name or abbreviation. */
export function terenaPartyRule(identifier: string): TerenaPartyRule | null {
  if (!identifier) return null;
  const party = partiesData.parties.find(
    (row) => row.id === identifier || row.short === identifier || row.name === identifier
  );
  const partyId = party?.id ?? identifier;
  let nomination: ReturnType<typeof terenaNominationRule> | undefined;
  try {
    nomination = terenaNominationRule(partyId);
  } catch {
    nomination = undefined;
  }
  if (!party || !nomination) return null;
  const meta = RULE_META[nomination.id] ?? RULE_META.independent;
  const entry = nomination as typeof nomination & {
    member_weight?: number;
    affiliate_union_delegate_weight?: number;
    entry_requirements?: Record<string, unknown>;
  };
  return {
    partyId,
    ruleId: nomination.id,
    label: meta.label,
    description: meta.description,
    notes: nomination.notes ?? "",
    leadershipElectorate: meta.leadershipElectorate,
    nominationAuthority: meta.nominationAuthority,
    organizationStructure: meta.organizationStructure,
    leadershipRule: meta.leadershipRule,
    nominationRule: meta.nominationRule,
    memberWeight: entry.member_weight ?? 1,
    affiliateWeight: entry.affiliate_union_delegate_weight ?? 0,
    caucusEndorsementThreshold:
      typeof entry.entry_requirements?.assembly_caucus_endorsement_fraction === "number"
        ? entry.entry_requirements.assembly_caucus_endorsement_fraction
        : null,
    supporterParticipation: meta.supporterParticipation,
    conventionDelegates: meta.conventionDelegates,
    provincialDelegateWeighting: meta.provincialDelegateWeighting,
    directMemberBallot: meta.directMemberBallot,
  };
}

/** Left-to-right Assembly seating order for the six Terena membership parties. */
const SPECTRUM_ORDER: Record<string, number> = {
  PARTY_LAB: 10,
  PARTY_GRN: 20,
  PARTY_CR: 30,
  PARTY_RL: 40,
  PARTY_NU: 50,
  PARTY_PM: 60,
};

export function terenaPartySpectrumOrder(
  canonicalPartyId?: string | null,
  name?: string | null
): number {
  if (canonicalPartyId && canonicalPartyId in SPECTRUM_ORDER) {
    return SPECTRUM_ORDER[canonicalPartyId]!;
  }
  const match = partiesData.parties.find(
    (party) => party.organization_type === "membership_party" && party.name === name
  );
  if (match && match.id in SPECTRUM_ORDER) return SPECTRUM_ORDER[match.id]!;
  if (name === "Independent" || name === "Independents") return 45;
  return 100;
}
