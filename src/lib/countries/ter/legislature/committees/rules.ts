/**
 * Pure rules for Terena National Assembly committees.
 *
 * Committees are advisory bodies created under Article IV, Section 2. They
 * review legislation, publish recommendations and question ministers; they do
 * not hold a veto over floor votes. Everything here is plain data in and out.
 */

export type TerenaCommitteeId =
  | "finance-budget"
  | "labour-social"
  | "economic-affairs"
  | "justice-constitutional"
  | "foreign-defence"
  | "infrastructure-environment";

export interface TerenaCommitteeDefinition {
  id: TerenaCommitteeId;
  name: string;
  shortName: string;
  description: string;
  domains: readonly string[];
}

export const TERENA_ASSEMBLY_COMMITTEES: readonly TerenaCommitteeDefinition[] = [
  {
    id: "finance-budget",
    name: "Finance and Budget",
    shortName: "Finance",
    description:
      "Reviews taxation, public spending, appropriations, borrowing and the national accounts.",
    domains: [
      "tax",
      "taxation",
      "budget",
      "appropriation",
      "appropriations",
      "spending",
      "revenue",
      "debt",
      "bond",
      "bonds",
      "banking",
      "bank",
      "fiscal",
      "treasury",
      "finance",
      "tariff",
    ],
  },
  {
    id: "labour-social",
    name: "Labour and Social Affairs",
    shortName: "Labour",
    description:
      "Reviews employment, wages, pensions, housing, health, education and social protection.",
    domains: [
      "labour",
      "labor",
      "employment",
      "wage",
      "wages",
      "worker",
      "workers",
      "union",
      "pension",
      "pensions",
      "social",
      "welfare",
      "health",
      "housing",
      "education",
      "family",
      "childcare",
    ],
  },
  {
    id: "economic-affairs",
    name: "Economic Affairs",
    shortName: "Economy",
    description:
      "Reviews industry, trade, competition, agriculture, investment and business regulation.",
    domains: [
      "economy",
      "economic",
      "trade",
      "industry",
      "industrial",
      "agriculture",
      "agricultural",
      "competition",
      "corporate",
      "corporation",
      "corporations",
      "business",
      "small_business",
      "investment",
      "market",
      "markets",
      "consumer",
    ],
  },
  {
    id: "justice-constitutional",
    name: "Justice and Constitutional Affairs",
    shortName: "Justice",
    description:
      "Reviews courts, civil rights, elections, constitutional amendments and the rule of law.",
    domains: [
      "justice",
      "judicial",
      "court",
      "courts",
      "constitution",
      "constitutional",
      "amendment",
      "amendment_catalogue",
      "election",
      "elections",
      "electoral",
      "rights",
      "civil_liberties",
      "impeachment",
      "recall",
      "censure",
      "police",
      "prison",
      "immigration",
    ],
  },
  {
    id: "foreign-defence",
    name: "Foreign Affairs and Defence",
    shortName: "Foreign Affairs",
    description:
      "Reviews treaties, diplomacy, armed forces, defence procurement and international obligations.",
    domains: [
      "foreign",
      "diplomacy",
      "diplomatic",
      "treaty",
      "treaties",
      "defence",
      "defense",
      "military",
      "armed_forces",
      "army",
      "navy",
      "air_force",
      "war",
      "conflict",
      "border",
      "sanction",
      "sanctions",
    ],
  },
  {
    id: "infrastructure-environment",
    name: "Infrastructure and Environment",
    shortName: "Infrastructure",
    description:
      "Reviews transport, energy, water, construction, climate and environmental protection.",
    domains: [
      "infrastructure",
      "transport",
      "rail",
      "railway",
      "road",
      "roads",
      "port",
      "ports",
      "aviation",
      "energy",
      "electricity",
      "water",
      "construction",
      "environment",
      "environmental",
      "climate",
      "emissions",
      "conservation",
      "forest",
      "mining",
      "extraction",
    ],
  },
];

export const TERENA_COMMITTEE_IDS: readonly TerenaCommitteeId[] = TERENA_ASSEMBLY_COMMITTEES.map(
  (committee) => committee.id
);

export const TERENA_COMMITTEE_SIZE = 15;
export const TERENA_COMMITTEE_CHAIR_ELECTION_TURNS = 2;
export const TERENA_COMMITTEE_RECORD_LIMIT = 80;
/**
 * Standing orders: each Floor Leader has six turns from the start of a new
 * term (or from a committee document opening) to fill their party's allocated
 * seats. After the window closes, unfilled seats go to automatic proportional
 * assignment. A party with no eligible Floor Leader falls back immediately.
 */
export const TERENA_COMMITTEE_ASSIGNMENT_WINDOW_TURNS = 6;
/** Maximum simultaneous committee seats one Assembly member may hold. */
export const TERENA_COMMITTEE_MAX_PER_MEMBER = 2;

export type TerenaCommitteeRecommendation =
  "recommend_pass" | "recommend_amend" | "recommend_reject" | "no_recommendation";

export const TERENA_COMMITTEE_RECOMMENDATION_LABEL: Record<TerenaCommitteeRecommendation, string> =
  {
    recommend_pass: "Recommend passage",
    recommend_amend: "Recommend amendment",
    recommend_reject: "Recommend rejection",
    no_recommendation: "No recommendation",
  };

export function committeeDefinition(id: string): TerenaCommitteeDefinition | null {
  return TERENA_ASSEMBLY_COMMITTEES.find((committee) => committee.id === id) ?? null;
}

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export interface CommitteeBillInput {
  title?: string | null;
  summary?: string | null;
  category?: string | null;
}

/**
 * Route a bill to the most relevant committee from its category, title and
 * summary. Returns null when no domain keyword matches, in which case any
 * committee may record a review.
 */
export function committeeForBill(
  bill: CommitteeBillInput,
  committees: readonly TerenaCommitteeDefinition[] = TERENA_ASSEMBLY_COMMITTEES
): TerenaCommitteeId | null {
  const category = tokens(String(bill.category ?? "")).join(" ");
  const title = tokens(String(bill.title ?? ""));
  const summary = tokens(String(bill.summary ?? ""));
  let best: { id: TerenaCommitteeId; score: number } | null = null;
  for (const committee of committees) {
    let score = 0;
    for (const domain of committee.domains) {
      const needle = domain.toLowerCase();
      if (category === needle || category.includes(needle)) score += 6;
      if (title.some((token) => token === needle || token.startsWith(`${needle}_`))) score += 3;
      if (summary.some((token) => token === needle)) score += 1;
      if (domain.includes("_")) {
        const words = domain.split("_");
        if (words.every((word) => title.includes(word))) score += 3;
        if (words.every((word) => summary.includes(word))) score += 1;
      }
    }
    if (score > 0 && (best === null || score > best.score)) {
      best = { id: committee.id, score };
    }
  }
  return best?.id ?? null;
}

export interface PartySeatInput {
  party: string;
  seats: number;
}

/**
 * Allocate committee seats to parties by largest remainder, with at least one
 * seat for every represented party when the committee is large enough.
 */
export function allocateCommitteeSeats(
  partySeats: readonly PartySeatInput[],
  size: number = TERENA_COMMITTEE_SIZE
): Map<string, number> {
  const parties = partySeats
    .filter((row) => row.seats > 0)
    .map((row) => ({ party: row.party, seats: row.seats }))
    .sort((a, b) => b.seats - a.seats || a.party.localeCompare(b.party));
  const allocation = new Map<string, number>();
  if (parties.length === 0 || size <= 0) return allocation;
  if (parties.length >= size) {
    for (const row of parties.slice(0, size)) allocation.set(row.party, 1);
    return allocation;
  }
  const total = parties.reduce((sum, row) => sum + row.seats, 0);
  const quotas = parties.map((row) => ({
    party: row.party,
    seats: row.seats,
    exact: (row.seats / total) * size,
    remainder: (row.seats / total) * size - Math.floor((row.seats / total) * size),
  }));
  let assigned = 0;
  for (const row of quotas) {
    const base = Math.min(row.seats, Math.floor(row.exact));
    allocation.set(row.party, base);
    assigned += base;
  }
  for (const row of quotas) {
    if ((allocation.get(row.party) ?? 0) === 0) {
      allocation.set(row.party, 1);
      assigned += 1;
    }
  }
  if (assigned > size) {
    const order = [...quotas].sort(
      (a, b) =>
        (allocation.get(a.party) ?? 0) - (allocation.get(b.party) ?? 0) ||
        a.remainder - b.remainder ||
        a.party.localeCompare(b.party)
    );
    let excess = assigned - size;
    for (const row of order) {
      if (excess <= 0) break;
      const current = allocation.get(row.party) ?? 0;
      if (current > 1) {
        allocation.set(row.party, current - 1);
        excess -= 1;
      }
    }
  }
  const remainderOrder = [...quotas].sort(
    (a, b) => b.remainder - a.remainder || b.seats - a.seats || a.party.localeCompare(b.party)
  );
  let guard = 0;
  while (assigned < size && guard < size * 4) {
    guard += 1;
    let progressed = false;
    for (const row of remainderOrder) {
      if (assigned >= size) break;
      const current = allocation.get(row.party) ?? 0;
      if (current >= row.seats) continue;
      allocation.set(row.party, current + 1);
      assigned += 1;
      progressed = true;
    }
    if (!progressed) break;
  }
  return allocation;
}

export interface CommitteeMemberInput {
  memberId: string;
  party: string;
}

function hashRank(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619) >>> 0;
  }
  return value;
}

/** Policy priorities each committee reviews for member-subject matching. */
const PRIORITY_COMMITTEES: Record<string, readonly TerenaCommitteeId[]> = {
  ISS_LABOR: ["labour-social"],
  ISS_WELFARE: ["labour-social"],
  ISS_HOUSING: ["labour-social", "infrastructure-environment"],
  ISS_CLIMATE: ["infrastructure-environment"],
  ISS_OWNERSHIP: ["economic-affairs"],
  ISS_TRADE: ["economic-affairs", "foreign-defence"],
  ISS_LIBERTY: ["justice-constitutional"],
  ISS_IMMIGRATION: ["justice-constitutional", "labour-social"],
  ISS_POLICING: ["justice-constitutional"],
  ISS_DECENT: ["labour-social"],
  ISS_EXEC: ["justice-constitutional"],
  ISS_REFORM: ["justice-constitutional"],
  ISS_CONCORD: ["foreign-defence"],
  ISS_VASKARA: ["foreign-defence"],
  ISS_DEFENSE: ["foreign-defence"],
  ISS_COURTS: ["justice-constitutional"],
};

export interface CommitteeAssignmentCandidate {
  memberId: string;
  policyPriorities?: readonly string[];
  committeeCount?: number;
}

/**
 * Lower scores are placed first. Existing committee load outweighs interest
 * matching, which outweighs the term rotation tiebreak. The score is plain
 * arithmetic so the fallback stays deterministic and cheap.
 */
export function committeeAssignmentScore(
  committeeId: TerenaCommitteeId,
  candidate: CommitteeAssignmentCandidate,
  termCycle: number
): number {
  let score = hashRank(`${termCycle}:${committeeId}:${candidate.memberId}`) % 1000;
  score += Math.max(0, candidate.committeeCount ?? 0) * 5000;
  for (const priority of candidate.policyPriorities ?? []) {
    if ((PRIORITY_COMMITTEES[priority] ?? []).includes(committeeId)) score -= 2000;
  }
  return score;
}

/**
 * Deterministic membership plan across all committees. Each party receives
 * committee seats proportional to its Assembly seats and rotates its members
 * through those seats by term cycle so backbenchers take turns.
 */
export function planCommitteeMemberships(
  members: readonly CommitteeMemberInput[],
  options: { size?: number; termCycle?: number } = {}
): Record<TerenaCommitteeId, string[]> {
  const size = options.size ?? TERENA_COMMITTEE_SIZE;
  const termCycle = options.termCycle ?? 0;
  const byParty = new Map<string, string[]>();
  for (const member of members) {
    const list = byParty.get(member.party) ?? [];
    list.push(member.memberId);
    byParty.set(member.party, list);
  }
  for (const list of byParty.values()) {
    list.sort(
      (a, b) => hashRank(`${termCycle}:${a}`) - hashRank(`${termCycle}:${b}`) || a.localeCompare(b)
    );
  }
  const partySeats = Array.from(byParty.entries()).map(([party, list]) => ({
    party,
    seats: list.length,
  }));
  const cursors = new Map<string, number>();
  const plan = {} as Record<TerenaCommitteeId, string[]>;
  for (const committee of TERENA_ASSEMBLY_COMMITTEES) {
    const allocation = allocateCommitteeSeats(partySeats, size);
    const assigned: string[] = [];
    const parties = Array.from(allocation.keys()).sort((a, b) => a.localeCompare(b));
    for (const party of parties) {
      const count = allocation.get(party) ?? 0;
      const pool = byParty.get(party) ?? [];
      if (pool.length === 0) continue;
      let cursor = cursors.get(party) ?? 0;
      for (let i = 0; i < count; i++) {
        const memberId = pool[cursor % pool.length]!;
        cursor += 1;
        if (!assigned.includes(memberId)) assigned.push(memberId);
      }
      cursors.set(party, cursor);
    }
    plan[committee.id] = assigned.slice(0, size);
  }
  return plan;
}

export interface CommitteeBallotInput {
  voterId: string;
  candidateId: string;
}

export interface CommitteeChairCandidate {
  memberId: string;
  party: string;
}

export interface CommitteeChairResult {
  winnerMemberId: string | null;
  counts: Record<string, number>;
  ballotsCast: number;
  tieBreak: boolean;
}

/** Count a chair ballot. A tie breaks by party seats in the Assembly, then member id. */
export function decideCommitteeChair(
  ballots: readonly CommitteeBallotInput[],
  candidates: readonly CommitteeChairCandidate[],
  partySeats: Readonly<Record<string, number>> = {}
): CommitteeChairResult {
  const ids = new Set(candidates.map((row) => row.memberId));
  const counts: Record<string, number> = {};
  for (const candidate of candidates) counts[candidate.memberId] = 0;
  const seen = new Set<string>();
  let ballotsCast = 0;
  for (const ballot of ballots) {
    if (seen.has(ballot.voterId)) continue;
    if (!ids.has(ballot.candidateId)) continue;
    seen.add(ballot.voterId);
    counts[ballot.candidateId] = (counts[ballot.candidateId] ?? 0) + 1;
    ballotsCast += 1;
  }
  if (ballotsCast === 0) {
    return { winnerMemberId: null, counts, ballotsCast, tieBreak: false };
  }
  const sorted = [...candidates].sort(
    (a, b) =>
      (counts[b.memberId] ?? 0) - (counts[a.memberId] ?? 0) ||
      (partySeats[b.party] ?? 0) - (partySeats[a.party] ?? 0) ||
      a.memberId.localeCompare(b.memberId)
  );
  const top = sorted[0];
  if (!top || (counts[top.memberId] ?? 0) === 0) {
    return { winnerMemberId: null, counts, ballotsCast, tieBreak: false };
  }
  const tied = sorted.filter((row) => counts[row.memberId] === counts[top.memberId]);
  const tieBreak = tied.length > 1;
  return { winnerMemberId: top.memberId, counts, ballotsCast, tieBreak };
}

export interface CommitteeReviewInput {
  memberId: string;
  recommendation: TerenaCommitteeRecommendation;
  recordedAtTurn?: number;
}

export interface CommitteeReport {
  status: "pending" | "reported";
  recommendation: TerenaCommitteeRecommendation;
  recorded: number;
  quorum: number;
  counts: Record<TerenaCommitteeRecommendation, number>;
}

export function committeeReportQuorum(memberCount: number): number {
  if (memberCount <= 0) return 1;
  return Math.max(2, Math.min(5, Math.ceil(memberCount / 4)));
}

/**
 * Advisory committee outcome from each member's latest recorded review. A tie
 * or lack of quorum produces no recommendation; a recommendation never blocks
 * a floor vote.
 */
export function tallyCommitteeRecommendations(
  reviews: readonly CommitteeReviewInput[],
  memberIds: readonly string[]
): CommitteeReport {
  const allowed = new Set(memberIds);
  const latest = new Map<string, TerenaCommitteeRecommendation>();
  for (const review of reviews) {
    if (!allowed.has(review.memberId)) continue;
    latest.set(review.memberId, review.recommendation);
  }
  const counts: Record<TerenaCommitteeRecommendation, number> = {
    recommend_pass: 0,
    recommend_amend: 0,
    recommend_reject: 0,
    no_recommendation: 0,
  };
  for (const recommendation of latest.values()) counts[recommendation] += 1;
  const recorded = latest.size;
  const quorum = committeeReportQuorum(memberIds.length);
  const choices: TerenaCommitteeRecommendation[] = [
    "recommend_pass",
    "recommend_amend",
    "recommend_reject",
    "no_recommendation",
  ];
  const ranked = [...choices].sort((a, b) => counts[b] - counts[a]);
  const top = ranked[0]!;
  const tied = ranked.filter((choice) => counts[choice] === counts[top]);
  if (recorded < quorum || counts[top] === 0 || tied.length > 1) {
    return { status: "pending", recommendation: "no_recommendation", recorded, quorum, counts };
  }
  return { status: "reported", recommendation: top, recorded, quorum, counts };
}

export const TERENA_COMMITTEE_OVERSIGHT_TARGETS: Record<TerenaCommitteeId, string> = {
  "finance-budget": "Treasury",
  "labour-social": "Labour and Social Affairs",
  "economic-affairs": "Economic Affairs",
  "justice-constitutional": "Justice",
  "foreign-defence": "Foreign Affairs and Defence",
  "infrastructure-environment": "Infrastructure and Environment",
};

export function committeeRecommendationLabel(
  recommendation: TerenaCommitteeRecommendation
): string {
  return TERENA_COMMITTEE_RECOMMENDATION_LABEL[recommendation];
}
