export interface OrganizationRow {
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
  issues: string[];
  priorities: Array<{ issueId: string; salience: number; direction: number }>;
  status: string;
  leadership: { kind: string; name: string; title: string };
  treasury: number;
  capacity: number;
  baseConstituents: number;
  explicitMemberCount: number;
  linkedSectorTypes: string[];
  nativeUnionCount: number;
  mediaProfile: {
    ownership: string;
    editorialStance: number;
    audienceSize: number;
    credibility: number;
    licenseStatus: string;
    reportsPerTurn: number;
    editorialCapacity: number;
    reach: string[];
  } | null;
  restriction: { reason: string; imposedTurn: number; caseFiled: boolean } | null;
  viewerMembership: { role: string; isLeader: boolean; participationScore: number } | null;
  nativeUnions: Array<{
    id: string;
    name: string;
    sectorType: string;
    approval: number;
    suspended: boolean;
    hasPlayerLeader: boolean;
  }>;
}

export interface OpinionView {
  turn: number;
  national: {
    governmentApproval: number;
    institutionalTrust: Record<string, number>;
    issueSalience: Record<string, number>;
    confidence: number;
  };
  regions: Array<{
    regionId: string;
    regionName: string;
    governmentApproval: number;
    institutionalTrust: Record<string, number>;
    confidence: number;
    topIssues: Array<{ issueId: string; name: string; salience: number }>;
    drivers: Array<{ id: string; label: string; effect: number; detail: string }>;
  }>;
  groups: Array<{
    groupId: string;
    name: string;
    weight: number;
    governmentApproval: number;
    institutionalTrust: Record<string, number>;
    topIssues: string[];
  }>;
  drivers: Array<{ id: string; label: string; effect: number; detail: string }>;
  mediaCoverage: {
    reports: number;
    editorials: number;
    outlets: number;
    pressFreedomNote: string;
  };
  civilSocietyActivity: { advocacy: number; activeEvents: number; participants: number };
  uncertainty: number;
  prevDelta: { governmentApproval: number };
}

export interface EventView {
  id: string;
  orgId: string;
  orgSlug: string | null;
  orgName: string;
  kind: string;
  title: string;
  description: string;
  issueId?: string;
  regionIds: string[];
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
}

export interface MediaView {
  id: string;
  title: string;
  content: string;
  newsKind: "report" | "editorial";
  authorName: string;
  organizationSlug: string | null;
  organizationName: string | null;
  ownership: string | null;
  editorialStance: number | null;
  credibility: number | null;
  regions: string[];
  turn: number | null;
  createdAt: string;
}

export interface DirectoryResponse {
  seeded: boolean;
  currentTurn: number;
  currentYear: number;
  constitution: {
    civilLiberties: string;
    pressFreedom: string;
    civilSocietyNote: string;
    pressNote: string;
    protestPermitRequired: boolean;
    editorialLicenseRequired: boolean;
  } | null;
  categories: Array<{ id: string; label: string }>;
  regions: Array<{ id: string; name: string }>;
  organizations: OrganizationRow[];
  events: EventView[];
  media: MediaView[];
  opinion: OpinionView | null;
  viewer: { characterId: string; name: string; actions: number } | null;
}

export const EVENT_KIND_LABELS: Record<string, string> = {
  petition: "Petition",
  campaign: "Public campaign",
  protest: "Protest",
  demonstration: "Demonstration",
  meeting: "Public meeting",
};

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

export function trustEntries(trust: Record<string, number> | undefined) {
  const order = ["courts", "assembly", "executive", "media", "unions", "civilSociety"];
  return order.map((key) => ({
    key,
    label: key === "civilSociety" ? "Civil society" : modeLabel(key),
    value: trust?.[key] ?? 50,
  }));
}
