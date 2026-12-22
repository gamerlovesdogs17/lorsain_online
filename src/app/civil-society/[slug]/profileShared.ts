export interface ProfileResponse {
  currentTurn: number;
  currentYear: number;
  regions: Array<{ id: string; name: string }>;
  organization: {
    id: string;
    slug: string;
    canonicalId: string;
    name: string;
    shortName: string;
    category: string;
    categoryLabel: string;
    description: string;
    constituencyLabel: string;
    regions: string[];
    issueIds: string[];
    issues: string[];
    priorities: Array<{ issueId: string; name: string; salience: number; direction: number }>;
    status: string;
    leadership: { kind: string; name: string; title: string; sinceTurn: number | null };
    treasury: number;
    capacity: number;
    baseConstituents: number;
    explicitMemberCount: number;
    linkedSectorTypes: string[];
    alignment: number;
    restriction: {
      reason: string;
      imposedTurn: number;
      caseFiled: boolean;
      reviewNote: string;
    } | null;
  };
  viewer: {
    characterId: string;
    name: string;
    actions: number;
    membership: {
      role: string;
      joinedTurn: number;
      duesPaidTotal: number;
      contributionTotal: number;
      participationScore: number;
    } | null;
    isLeader: boolean;
    canAssumeLeadership: boolean;
    assumptions: string[];
  } | null;
  membershipOptions: {
    joinable: boolean;
    joinBlockedReason: string | null;
    dues: number;
    treasury: number;
  };
  members: Array<{
    memberKind: string;
    memberName: string;
    role: string;
    joinedTurn: number;
    duesPaidTotal: number;
    contributionTotal: number;
    participationScore: number;
  }>;
  advocacy: Array<{
    id: string;
    kind: string;
    targetKind?: string;
    targetName?: string;
    stance?: string;
    issueName: string;
    turn: number;
    note: string;
    amount?: number;
    conditions?: string[];
    active: boolean;
    actorName: string;
    createdAt: string;
  }>;
  events: Array<{
    id: string;
    orgSlug: string | null;
    kind: string;
    title: string;
    description: string;
    regionNames: string[];
    status: string;
    startTurn: number;
    durationTurns: number;
    endTurn: number;
    plannedParticipants: number;
    actualParticipants: number;
    capacityCost: number;
    moneyCost: number;
    permitStatus: string;
    permitNote?: string;
    outcomeSummary?: string;
    createdByName: string;
    createdTurn: number;
  }>;
  mediaPosts: Array<{
    id: string;
    title: string;
    content: string;
    newsKind: "report" | "editorial";
    authorName: string;
    regions: string[];
    turn: number | null;
    createdAt: string;
  }>;
  outletState: {
    ownership: string;
    editorialStance: number;
    audienceSize: number;
    credibility: number;
    licenseStatus: string;
    reportsPerTurn: number;
    editorialsPerTurn: number;
    editorialCapacity: number;
    editorialPostsThisTurn: number;
    allowedEditorialsThisTurn: number;
    canPublishEditorial: boolean;
    blockedReason: string | null;
    reach: string[];
  } | null;
  billOptions: Array<{
    id: string;
    title: string;
    summary: string;
    status: string;
    sponsorName: string;
    issues: string[];
    stance: "support" | "oppose" | "neutral";
    score: number;
    relevant: boolean;
  }>;
  officialOptions: Array<{
    targetKind: "character" | "npp";
    targetId: string;
    name: string;
    party: string;
    role: string;
    relationshipScore: number;
  }>;
  candidateOptions: Array<{
    targetKind: "character" | "npp";
    targetId: string;
    name: string;
    basis: string;
  }>;
  myCorporations: Array<{ id: string; name: string; type: string; liquidCapital: number }>;
  nativeUnions: Array<{
    id: string;
    name: string;
    sectorType: string;
    approval: number;
    treasury: number;
    duesPerWorkerAnnual: number;
    suspended: boolean;
    hasPlayerLeader: boolean;
    activeServices: string[];
  }>;
  labourRelations: {
    campaigns: Array<{
      id: string;
      unionId: string;
      unionName: string;
      sectorType: string;
      status: string;
      currentOfferWage: number | null;
      escalationLevel: string;
      startedAtTurn: number | null;
    }>;
    agreements: Array<{
      id: string;
      unionId: string;
      unionName: string;
      sectorType: string;
      wageLevel: number;
      status: string;
      expiresAtTurn: number;
      sectorCount: number;
    }>;
  };
  constitution: {
    civilLiberties: string;
    pressFreedom: string;
    civilSocietyNote: string;
    pressNote: string;
    permitRequiredForProtest: boolean;
    permitRequiredForCampaign: boolean;
    registrationRequired: boolean;
    suspensionAuthority: string;
    restrictionReviewable: boolean;
  };
  activeEventCount: number;
}

export const ADVOCACY_LABELS: Record<string, string> = {
  bill_stance: "Bill position",
  candidate_endorsement: "Candidate endorsement",
  legislative_recommendation: "Legislative recommendation",
  meeting: "Meeting with official",
  policy_commitment: "Policy commitment",
  public_statement: "Public statement",
  contribution: "Contribution",
  media_contribution: "Editorial published",
};

export const EVENT_KINDS: Array<[string, string]> = [
  ["petition", "Petition"],
  ["campaign", "Public campaign"],
  ["protest", "Protest"],
  ["demonstration", "Demonstration"],
  ["meeting", "Public meeting"],
];

export const EVENT_STATUS_LABELS: Record<string, string> = {
  planned: "Planned",
  active: "Active now",
  completed: "Completed",
  cancelled: "Cancelled",
  blocked: "Blocked",
};

export const PERMIT_LABELS: Record<string, string> = {
  not_required: "Permit not required",
  pending: "Permit pending",
  granted: "Permit granted",
  denied: "Permit denied",
};

export function modeLabel(value: string): string {
  return value.replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase());
}

export function stanceLabel(value: string): string {
  if (value === "support") return "Supports";
  if (value === "oppose") return "Opposes";
  if (value === "conditional") return "Conditional";
  return "Neutral";
}

export function alignmentLabel(value: number): string {
  if (value >= 0.35) return "Close to the governing order";
  if (value >= 0.1) return "Leaning toward the governing order";
  if (value <= -0.35) return "Opposed to the governing order";
  if (value <= -0.1) return "Leaning against the governing order";
  return "Mixed relationship";
}

export type ProfileAction = (
  payload: Record<string, unknown>,
  successMessage: string
) => Promise<boolean>;
