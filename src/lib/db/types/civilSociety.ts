import type { ObjectId } from "mongodb";

export const CIVIL_SOCIETY_CATEGORIES = [
  "union",
  "employer_association",
  "professional_association",
  "environmental",
  "civil_liberties",
  "agricultural",
  "regional_advocacy",
  "community",
  "civic_institution",
  "media",
] as const;
export type CivilSocietyCategory = (typeof CIVIL_SOCIETY_CATEGORIES)[number];

export const CIVIL_SOCIETY_CATEGORY_LABELS: Record<CivilSocietyCategory, string> = {
  union: "Labor unions",
  employer_association: "Employer and business associations",
  professional_association: "Professional associations",
  environmental: "Environmental organizations",
  civil_liberties: "Civil liberties organizations",
  agricultural: "Agricultural associations",
  regional_advocacy: "Regional advocacy organizations",
  community: "Community organizations",
  civic_institution: "Civic institutions",
  media: "Media organizations",
};

export interface CivilSocietyPriority {
  issueId: string;
  salience: number;
  /** -1 to 1, where positive supports the high side of the canonical issue scale. */
  direction: number;
}

export interface CivilSocietyMediaProfile {
  ownership: string;
  editorialStance: number;
  audienceSize: number;
  reachRegionIds: string[];
  credibility: number;
  reportingPriorities: string[];
  reportsPerTurn: number;
  editorialsPerTurn: number;
  licenseStatus: "licensed" | "restricted" | "public_charter";
  /** Editorial capacity regenerates each turn. It is separate from money. */
  editorialCapacity: number;
  lastPublishedTurn?: number;
  /** Story keys already covered recently, used to avoid repeating the same record. */
  recentStoryKeys?: string[];
}

export interface CivilSocietyRestriction {
  reason: string;
  imposedTurn: number;
  status: "active" | "lifted";
  caseId?: string;
  liftedTurn?: number;
  liftedByCaseId?: string;
}

export interface CivilSocietyOrganization {
  _id: ObjectId;
  canonicalId: string;
  slug: string;
  countryId: "TER";
  name: string;
  shortName: string;
  category: CivilSocietyCategory;
  description: string;
  constituencyLabel: string;
  regionIds: string[];
  issueIds: string[];
  leanPartyIds: string[];
  priorities: CivilSocietyPriority[];
  status: "active" | "suspended";
  leadership: {
    kind: "character" | "npc" | "vacant";
    characterId?: ObjectId;
    name?: string;
    title: string;
    sinceTurn?: number;
  };
  /** Real TRN held by the organization. It changes only through explicit transfers. */
  treasury: number;
  /** 0 to 100 organizing capacity, regenerated each turn and spent on civic actions. */
  capacity: number;
  /** Constituents derived from native unions, sectors or population. Never added to explicit members. */
  baseConstituents: number;
  explicitMemberCount: number;
  linkedUnionSectorTypes: string[];
  linkedNativeUnionIds: ObjectId[];
  linkedSectorTypes: string[];
  mediaProfile?: CivilSocietyMediaProfile;
  restriction?: CivilSocietyRestriction;
  founderCharacterId?: ObjectId;
  lastActionTurn?: number;
  lastProcessedTurn?: number;
  relationships?: Array<{
    subjectKind: "character" | "npp" | "party";
    subjectId: string;
    subjectName?: string;
    score: number;
    lastTurn: number;
  }>;
  createdTurn: number;
  createdAt: Date;
  updatedAt: Date;
}

export type CivilSocietyMemberKind = "character" | "corporation";
export type CivilSocietyMemberRole = "member" | "steward" | "officer" | "leader";

export interface CivilSocietyMembership {
  _id: ObjectId;
  orgId: ObjectId;
  countryId: "TER";
  memberKind: CivilSocietyMemberKind;
  memberId: ObjectId;
  memberName: string;
  role: CivilSocietyMemberRole;
  joinedTurn: number;
  status: "active" | "left";
  duesPaidTotal: number;
  contributionTotal: number;
  participationScore: number;
  chapterRegionId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type CivilSocietyAdvocacyKind =
  | "bill_stance"
  | "candidate_endorsement"
  | "legislative_recommendation"
  | "meeting"
  | "policy_commitment"
  | "public_statement"
  | "contribution"
  | "media_contribution";

export interface CivilSocietyAdvocacyRecord {
  _id: ObjectId;
  orgId: ObjectId;
  countryId: "TER";
  kind: CivilSocietyAdvocacyKind;
  targetKind?: "bill" | "character" | "npp" | "party" | "government" | "policy";
  targetId?: string;
  targetName?: string;
  stance?: "support" | "oppose" | "neutral" | "conditional";
  issueId?: string;
  turn: number;
  active: boolean;
  expiresTurn?: number;
  note: string;
  actorKind: "character" | "npc";
  actorId?: string;
  actorName: string;
  amount?: number;
  conditions?: string[];
  evidenceRefs?: string[];
  createdAt: Date;
}

export type CivilSocietyCivicEventKind =
  "petition" | "campaign" | "protest" | "demonstration" | "meeting";

export interface CivilSocietyCivicEvent {
  _id: ObjectId;
  orgId: ObjectId;
  orgName: string;
  countryId: "TER";
  kind: CivilSocietyCivicEventKind;
  title: string;
  description: string;
  issueId?: string;
  regionIds: string[];
  status: "planned" | "active" | "completed" | "cancelled" | "blocked";
  startTurn: number;
  durationTurns: number;
  endTurn: number;
  plannedParticipants: number;
  actualParticipants: number;
  participantCharacterIds: ObjectId[];
  capacityCost: number;
  moneyCost: number;
  evidenceRefs: string[];
  permitStatus: "not_required" | "pending" | "granted" | "denied";
  permitNote?: string;
  courtCaseId?: string;
  outcomeSummary?: string;
  effects?: {
    approvalModifier: number;
    issueSalienceDelta: number;
    institutionalTrustDelta: number;
  };
  createdByKind: "character" | "npc";
  createdById?: string;
  createdByName: string;
  createdTurn: number;
  updatedAt: Date;
}

export interface CivilSocietySentiment {
  governmentApproval: number;
  institutionalTrust: {
    courts: number;
    assembly: number;
    executive: number;
    media: number;
    unions: number;
    civilSociety: number;
  };
  issueSalience: Record<string, number>;
  confidence: number;
}

export interface CivilSocietyOpinionDriver {
  id: string;
  label: string;
  effect: number;
  detail: string;
}

export interface CivilSocietyOpinionSnapshot {
  _id: string;
  countryId: "TER";
  turn: number;
  national: CivilSocietySentiment;
  regions: Record<string, CivilSocietySentiment & { drivers: CivilSocietyOpinionDriver[] }>;
  groups: Record<
    string,
    CivilSocietySentiment & { name: string; weight: number; topIssues: string[] }
  >;
  drivers: CivilSocietyOpinionDriver[];
  mediaCoverage: {
    reports: number;
    editorials: number;
    outlets: number;
    pressFreedomNote: string;
  };
  civilSocietyActivity: {
    advocacy: number;
    activeEvents: number;
    participants: number;
  };
  uncertainty: number;
  prevDelta: { governmentApproval: number };
  computedAt: Date;
}
