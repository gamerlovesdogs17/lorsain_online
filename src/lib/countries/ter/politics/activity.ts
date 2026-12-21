import { nppHoldsPartyChair } from "@/lib/parties/rules/chairAuthority";
/**
 * Bounded, persistent Terena NPC political activity.
 *
 * This is not a second NPC engine. It runs inside the ordinary turn phases,
 * acts only on an NPP's native action lane and spends one existing action point
 * per action. Every effect is written through native party, election, faction
 * and relationship collections. NPPs never receive invented resources.
 */
import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import type {
  NPP,
  NppPoliticalAmbition,
  NppPoliticalMemory,
  NppPoliticalProfile,
  NppPoliticalPriority,
} from "@/lib/db/types/npp";
import type {
  NationalPartyCandidate,
  NationalPartyElection,
  NationalPartyVote,
} from "@/lib/db/types/nationalPartyElection";
import type { CaucusChairCandidate, CaucusChairVote } from "@/lib/db/types/caucusChairElection";
import type { CaucusMembership } from "@/lib/db/types/caucus";
import type { NPPRelationship } from "@/lib/db/types/nppInfluence";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { caucusesCollection } from "@/lib/db/repositories/caucuses";
import { caucusMembershipsCollection } from "@/lib/db/repositories/caucusMemberships";
import { nationalPartyElectionsCollection } from "@/lib/db/repositories/nationalPartyElections";
import { nationalPartyCandidatesCollection } from "@/lib/db/repositories/nationalPartyCandidates";
import { nationalPartyVotesCollection } from "@/lib/db/repositories/nationalPartyVotes";
import { caucusChairElectionsCollection } from "@/lib/db/repositories/caucusChairElections";
import { caucusChairCandidatesCollection } from "@/lib/db/repositories/caucusChairCandidates";
import { caucusChairVotesCollection } from "@/lib/db/repositories/caucusChairVotes";
import { nppRelationshipsCollection } from "@/lib/db/repositories/nppRelationships";
import { nppActsThisTurn } from "@/lib/nppAutonomy/v6/rules/actionCadence";
import { createNotifications, type NotificationInput } from "@/lib/notifications";
import {
  CANON_ISSUE_IDS,
  canonicalFactionPlatform,
  clamp,
  platformPoliticianCompatibility,
  politicianCompatibility,
} from "./rules";
import {
  chooseNpcLeadershipCandidate,
  terenaLeadershipCandidateEligibility,
  terenaLeadershipRule,
  terenaLeadershipVoteWeight,
  type LeadershipEndorsement,
  type LeadershipVoterFacts,
} from "./leadership";
import { refreshTerenaCaucusInfluence } from "./influence";
import { terenaFactionChairCandidacyEligibility } from "./chairEligibility";
import { billsCollection } from "@/lib/db/repositories/bills";
import { insertManyIgnoringDuplicateKey } from "@/lib/elections/duplicateKey";
import {
  offerInterpersonalCommitment,
  resolveInterpersonalCommitment,
  type InterpersonalCommitmentKind,
} from "@/lib/influence/rules/interpersonal";
import { capitalActionLogsCollection } from "@/lib/db/repositories/capitalActionLogs";
import canonParties from "../data/terena_parties.json";

const PROFILE_ACTIVITY_LIMIT = 12;
const PROFILE_MEMORY_LIMIT = 16;
const FACTION_CHANGE_COOLDOWN = 12;
const COMMITMENT_OFFER_COOLDOWN = 8;
const ACTION_COOLDOWN = 4;
const COMMITMENT_FULFILLMENT_ACTIONS: Record<
  InterpersonalCommitmentKind,
  readonly ("private_meeting" | "request_endorsement")[]
> = {
  meeting_followup: ["private_meeting", "request_endorsement"],
  policy_consultation: ["private_meeting"],
  campaign_support: ["request_endorsement"],
  constituency_service: ["private_meeting"],
  leadership_support: ["request_endorsement", "private_meeting"],
  legislative_support: ["request_endorsement", "private_meeting"],
  party_organizing: ["request_endorsement", "private_meeting"],
  constituency_activity: ["private_meeting"],
};

export interface TerenaPoliticalActivityResult {
  acted: number;
  candidacies: number;
  votes: number;
  endorsements: number;
  factionChanges: number;
  activityRecords: number;
  legislativeActivity: number;
  commitmentOffers: number;
  skipped: number;
}

function zeroResult(): TerenaPoliticalActivityResult {
  return {
    acted: 0,
    candidacies: 0,
    votes: 0,
    endorsements: 0,
    factionChanges: 0,
    activityRecords: 0,
    legislativeActivity: 0,
    commitmentOffers: 0,
    skipped: 0,
  };
}

function officeTypeOf(office: NPP["currentOffice"] | { type?: string } | null | undefined): string {
  if (!office) return "";
  if (typeof office === "string") return office;
  return typeof office === "object" && "type" in office ? String(office.type ?? "") : "";
}

function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619) >>> 0;
  }
  return value;
}

function canonicalPartyId(
  party: { canonicalPartyId?: string | null; name?: string } | null
): string | null {
  if (!party) return null;
  if (party.canonicalPartyId) return party.canonicalPartyId;
  return canonParties.parties.find((row) => row.name === party.name)?.id ?? null;
}

function knownPolicies(
  policies: NPP["policies"] | undefined
): { economic: number; social: number } | null {
  if (!policies) return null;
  if (typeof policies.economic !== "number" || !Number.isFinite(policies.economic)) return null;
  if (typeof policies.social !== "number" || !Number.isFinite(policies.social)) return null;
  return { economic: clamp(policies.economic, -5, 5), social: clamp(policies.social, -5, 5) };
}

function prioritiesFromPolicies(
  policies: ReturnType<typeof knownPolicies>
): NppPoliticalPriority[] {
  if (!policies) return [];
  const { economic, social } = policies;
  const priorities: NppPoliticalPriority[] = [];
  if (economic < -1) priorities.push("ISS_LABOR", "ISS_WELFARE");
  else if (economic > 1) priorities.push("ISS_TRADE", "ISS_DEFENSE");
  else priorities.push("ISS_HOUSING", "ISS_REFORM");
  if (social > 1) priorities.push("ISS_LIBERTY", "ISS_IMMIGRATION");
  else if (social < -1) priorities.push("ISS_POLICING", "ISS_DECENT");
  else priorities.push("ISS_CLIMATE");
  return [...new Set(priorities)].slice(0, 3) as NppPoliticalPriority[];
}

/** Build a stable profile from the NPP's own traits. Unknown positions stay empty. */
export function defaultTerenaPoliticalProfile(
  npp: Pick<NPP, "_id" | "party" | "homeState" | "personality" | "policies" | "currentOffice">
): NppPoliticalProfile {
  const seed = hash(`${npp._id.toString()}:${npp.party}:${npp.homeState}`);
  const office = officeTypeOf(npp.currentOffice);
  const ambitions: NppPoliticalAmbition[] = [];
  if (npp.personality.ambition >= 55) ambitions.push("party_leadership");
  if (npp.personality.ambition >= 65) ambitions.push("faction_leadership");
  if (office === "terAssembly") ambitions.push("policy_influence", "constituency_representation");
  else ambitions.push("assembly_seat");
  const uniqueAmbitions = [...new Set(ambitions)];
  const preferenceScore = seed % 3;
  const strategicPreference =
    preferenceScore === 0
      ? "coalition_builder"
      : preferenceScore === 1
        ? "principled_campaigner"
        : "institutional_operator";
  return {
    version: 1,
    ambitions: uniqueAmbitions,
    policyPriorities: prioritiesFromPolicies(knownPolicies(npp.policies)),
    careerObjective: uniqueAmbitions[0] ?? "policy_influence",
    institutionalLoyalty: Math.round(clamp(35 + npp.personality.loyalty * 0.45, 0, 100)),
    factionLoyalty: Math.round(clamp(30 + (100 - npp.personality.stubbornness) * 0.35, 0, 100)),
    strategicPreference,
    memories: [],
    recentActivities: [],
  };
}

function normalizeProfile(profile: NppPoliticalProfile | undefined, npp: NPP): NppPoliticalProfile {
  if (profile?.version === 1) {
    return {
      ...profile,
      ambitions: Array.isArray(profile.ambitions) ? profile.ambitions.slice(0, 5) : [],
      policyPriorities: Array.isArray(profile.policyPriorities)
        ? profile.policyPriorities.slice(0, 5)
        : [],
      memories: Array.isArray(profile.memories)
        ? profile.memories.slice(-PROFILE_MEMORY_LIMIT)
        : [],
      recentActivities: Array.isArray(profile.recentActivities)
        ? profile.recentActivities.slice(-PROFILE_ACTIVITY_LIMIT)
        : [],
    };
  }
  return defaultTerenaPoliticalProfile(npp);
}

function remember(
  profile: NppPoliticalProfile,
  entry: NppPoliticalMemory,
  currentTurn: number,
  options?: { touchAction?: boolean }
): NppPoliticalProfile {
  const activities = [...profile.recentActivities, entry].slice(-PROFILE_ACTIVITY_LIMIT);
  const memories = [...profile.memories, entry].slice(-PROFILE_MEMORY_LIMIT);
  return {
    ...profile,
    memories,
    recentActivities: activities,
    ...(options?.touchAction === false ? {} : { lastPoliticalActionTurn: currentTurn }),
  };
}

function endorsementFromRow(row: {
  id: string;
  source: string;
  name: string;
  weight?: number;
}): LeadershipEndorsement {
  return {
    id: row.id,
    source: row.source,
    name: row.name,
    weight: row.weight ?? 0.05,
  };
}

async function loadContext(db: Db, currentTurn: number) {
  const [
    npps,
    parties,
    caucuses,
    memberships,
    nationalElections,
    caucusElections,
    relationships,
    terenaCharacters,
  ] = await Promise.all([
    nppsCollection(db)
      .find(
        { countryId: "TER", retiredAt: null, isTechnocrat: { $ne: true } },
        {
          projection: {
            name: 1,
            party: 1,
            homeState: 1,
            policies: 1,
            personality: 1,
            currentOffice: 1,
            factionId: 1,
            actionPoints: 1,
            politicalInfluence: 1,
            politicalProfile: 1,
            retiredAt: 1,
          },
        }
      )
      .toArray(),
    politicalPartiesCollection(db)
      .find(
        { countryId: "TER" },
        {
          projection: {
            sequentialId: 1,
            name: 1,
            canonicalPartyId: 1,
            chairId: 1,
            chairNppId: 1,
          },
        }
      )
      .toArray(),
    caucusesCollection(db)
      .find(
        { countryId: "TER", disbandedAt: null },
        {
          projection: {
            name: 1,
            slug: 1,
            partyId: 1,
            canonicalId: 1,
            chairId: 1,
            chairNppId: 1,
            issuePositions: 1,
            platformRevision: 1,
          },
        }
      )
      .toArray(),
    caucusMembershipsCollection(db)
      .find(
        { countryId: "TER", status: "active" },
        { projection: { caucusId: 1, memberId: 1, memberType: 1, role: 1 } }
      )
      .toArray(),
    nationalPartyElectionsCollection(db)
      .find(
        { countryId: "TER", position: "chair", status: "voting", endTurn: { $gte: currentTurn } },
        { projection: { partyId: 1, endTurn: 1, startTurn: 1 } }
      )
      .toArray(),
    caucusChairElectionsCollection(db)
      .find(
        { countryId: "TER", status: "voting", endTurn: { $gte: currentTurn } },
        { projection: { caucusId: 1, partyId: 1, endTurn: 1 } }
      )
      .toArray(),
    nppRelationshipsCollection(db)
      .find({ totalAttempts: { $gte: 1 } })
      .toArray(),
    charactersCollection(db)
      .find(
        { countryId: "TER", retiredAt: { $exists: false } },
        { projection: { party: 1, homeState: 1 } }
      )
      .toArray(),
  ]);
  const nationalElectionIds = nationalElections.map((election) => election._id);
  const caucusElectionIds = caucusElections.map((election) => election._id);
  const [nationalCandidates, caucusCandidates, nationalVotes, caucusVotes, openBills] =
    await Promise.all([
      nationalElectionIds.length > 0
        ? nationalPartyCandidatesCollection(db)
            .find({ electionId: { $in: nationalElectionIds }, status: "active" })
            .toArray()
        : Promise.resolve([]),
      caucusElectionIds.length > 0
        ? caucusChairCandidatesCollection(db)
            .find({ electionId: { $in: caucusElectionIds }, status: "active" })
            .toArray()
        : Promise.resolve([]),
      nationalElectionIds.length > 0
        ? nationalPartyVotesCollection(db)
            .find(
              { electionId: { $in: nationalElectionIds } },
              { projection: { electionId: 1, voterId: 1, candidateId: 1 } }
            )
            .toArray()
        : Promise.resolve([]),
      caucusElectionIds.length > 0
        ? caucusChairVotesCollection(db)
            .find(
              { electionId: { $in: caucusElectionIds } },
              { projection: { electionId: 1, voterId: 1, candidateId: 1 } }
            )
            .toArray()
        : Promise.resolve([]),
      billsCollection(db)
        .find(
          {
            countryId: "TER",
            status: { $in: ["proposed", "active", "enrolled", "veto_override"] },
          },
          { projection: { title: 1, status: 1, category: 1 } }
        )
        .sort({ updatedAt: -1, proposedAt: -1 })
        .limit(20)
        .toArray(),
    ]);
  const nationalVoteByVoter = new Map<string, string>();
  for (const vote of nationalVotes) {
    nationalVoteByVoter.set(
      `${vote.electionId.toString()}:${vote.voterId.toString()}`,
      vote.candidateId.toString()
    );
  }
  const caucusVoteByVoter = new Map<string, string>();
  for (const vote of caucusVotes) {
    caucusVoteByVoter.set(
      `${vote.electionId.toString()}:${vote.voterId.toString()}`,
      vote.candidateId.toString()
    );
  }
  const characterIds = new Set<string>();
  for (const candidate of [...nationalCandidates, ...caucusCandidates]) {
    if (!candidate.isNpp && !candidate.nppId) characterIds.add(candidate.characterId.toString());
  }
  for (const relationship of relationships) characterIds.add(relationship.characterId.toString());
  const validCharacterIds = [...characterIds]
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));
  const characterRows =
    validCharacterIds.length > 0
      ? await charactersCollection(db)
          .find(
            { _id: { $in: validCharacterIds } },
            { projection: { policies: 1, factionId: 1, userId: 1, name: 1 } }
          )
          .toArray()
      : [];
  const characterById = new Map(characterRows.map((row) => [row._id.toString(), row]));
  const nationalCandidatesByElection = new Map<string, typeof nationalCandidates>();
  for (const candidate of nationalCandidates) {
    const key = candidate.electionId.toString();
    const list = nationalCandidatesByElection.get(key) ?? [];
    list.push(candidate);
    nationalCandidatesByElection.set(key, list);
  }
  const caucusCandidatesByElection = new Map<string, typeof caucusCandidates>();
  for (const candidate of caucusCandidates) {
    const key = candidate.electionId.toString();
    const list = caucusCandidatesByElection.get(key) ?? [];
    list.push(candidate);
    caucusCandidatesByElection.set(key, list);
  }
  const partyById = new Map(parties.map((party) => [String(party.sequentialId), party]));
  const partyByCanonical = new Map(parties.map((party) => [canonicalPartyId(party), party]));
  const caucusById = new Map(caucuses.map((caucus) => [caucus._id.toString(), caucus]));
  const caucusesByParty = new Map<string, typeof caucuses>();
  for (const caucus of caucuses) {
    const list = caucusesByParty.get(caucus.partyId) ?? [];
    list.push(caucus);
    caucusesByParty.set(caucus.partyId, list);
  }
  const membershipByMember = new Map<string, (typeof memberships)[number]>();
  for (const membership of memberships) {
    membershipByMember.set(`${membership.memberType}:${membership.memberId}`, membership);
  }
  const nationalByParty = new Map<string, NationalPartyElection>();
  for (const election of nationalElections) nationalByParty.set(election.partyId, election);
  const caucusElectionByCaucus = new Map<string, (typeof caucusElections)[number]>();
  for (const election of caucusElections)
    caucusElectionByCaucus.set(election.caucusId.toString(), election);
  const nppById = new Map(npps.map((row) => [row._id.toString(), row]));
  const provinceStatsByParty = new Map<
    string,
    { total: number; provinces: Record<string, number> }
  >();
  const addProvinceMember = (partyId: string, province: string | null | undefined) => {
    if (!province) return;
    let stats = provinceStatsByParty.get(partyId);
    if (!stats) {
      stats = { total: 0, provinces: {} };
      provinceStatsByParty.set(partyId, stats);
    }
    stats.provinces[province] = (stats.provinces[province] ?? 0) + 1;
    stats.total += 1;
  };
  for (const row of npps) addProvinceMember(row.party, row.homeState);
  for (const row of terenaCharacters) addProvinceMember(row.party, row.homeState);
  return {
    npps,
    parties,
    caucuses,
    memberships,
    partyById,
    partyByCanonical,
    caucusById,
    caucusesByParty,
    membershipByMember,
    nationalByParty,
    caucusElectionByCaucus,
    relationships,
    nppById,
    nationalCandidatesByElection,
    caucusCandidatesByElection,
    nationalVoteByVoter,
    caucusVoteByVoter,
    openBills,
    characterById,
    provinceStatsByParty,
  };
}

function nppFacts(
  npp: Pick<NPP, "_id" | "party" | "homeState" | "currentOffice">,
  context: Awaited<ReturnType<typeof loadContext>>,
  canonicalId: string
): LeadershipVoterFacts {
  const provinceStats = context.provinceStatsByParty.get(npp.party);
  const provinceMembers: Record<string, number> = provinceStats?.provinces ?? {};
  const total = provinceStats?.total ?? 0;
  const isAssembly = officeTypeOf(npp.currentOffice) === "terAssembly";
  const chairIsThis = context.caucusesByParty
    .get(npp.party)
    ?.some((caucus) => caucus.chairNppId?.equals(npp._id));
  return {
    member: true,
    provinceId: npp.homeState,
    partyProvinceMembers: provinceMembers,
    partyMemberTotal: total,
    delegate: canonicalId === "PARTY_GRN" ? isAssembly || Boolean(chairIsThis) : undefined,
  };
}

function factionPositionsFor(
  factionId: string | null | undefined,
  context: Awaited<ReturnType<typeof loadContext>>
) {
  if (!factionId) return null;
  const caucus = context.caucusById.get(factionId);
  if (!caucus) return null;
  return (
    caucus.issuePositions ??
    (caucus.canonicalId ? canonicalFactionPlatform(caucus.canonicalId) : null)
  );
}

function pickFaction(
  npp: NPP,
  context: Awaited<ReturnType<typeof loadContext>>
): (typeof context.caucuses)[number] | null {
  const caucuses = context.caucusesByParty.get(npp.party) ?? [];
  if (caucuses.length === 0) return null;
  const policies = knownPolicies(npp.policies);
  if (!policies) return null;
  let best: (typeof caucuses)[number] | null = null;
  let bestScore = -Infinity;
  for (const caucus of caucuses) {
    const positions =
      caucus.issuePositions ??
      (caucus.canonicalId ? canonicalFactionPlatform(caucus.canonicalId) : null);
    if (!positions) continue;
    const score = platformPoliticianCompatibility(positions, policies);
    if (score > bestScore) {
      bestScore = score;
      best = caucus;
    }
  }
  return bestScore >= 0.15 ? best : null;
}

function pickCommitmentKind(input: {
  hasLeadershipRace: boolean;
  office: string;
  priorityIssue: string | null;
}): "leadership_support" | "legislative_support" | "party_organizing" | "constituency_activity" {
  if (input.hasLeadershipRace) return "leadership_support";
  if (input.office === "terAssembly") return "legislative_support";
  if (input.priorityIssue) return "party_organizing";
  return "constituency_activity";
}

function commitmentTerms(kind: string, profile: NppPoliticalProfile, issue: string | null): string {
  if (kind === "leadership_support") {
    return profile.strategicPreference === "coalition_builder"
      ? "Consider backing the same leadership candidate after a policy discussion."
      : "Give a clear answer on the leadership race after a policy discussion.";
  }
  if (kind === "legislative_support") {
    return issue
      ? `Review the next ${issue.replace("ISS_", "").toLowerCase()} bill and say whether you can support it.`
      : "Review the next bill in committee and say where you stand.";
  }
  if (kind === "party_organizing") {
    return "Take part in one local party or faction organizing step before the next cycle.";
  }
  return "Follow up on one district request in the home province.";
}

export async function processTerenaPoliticalActivity(
  db: Db,
  now: Date,
  currentTurn: number
): Promise<TerenaPoliticalActivityResult> {
  const result = zeroResult();
  if (!Number.isFinite(now.getTime()) || !Number.isSafeInteger(currentTurn) || currentTurn < 1)
    throw new Error("Invalid Terena political activity turn");
  const context = await loadContext(db, currentTurn);
  if (context.npps.length === 0) return result;

  // Single custody: a player chair (chairId) is authoritative. Clear any stale
  // NPC chair pointer left beside it before NPCs read incumbent status.
  const staleChairParties = context.parties.filter(
    (party) => party.chairId != null && party.chairNppId != null
  );
  if (staleChairParties.length > 0) {
    await politicalPartiesCollection(db).bulkWrite(
      staleChairParties.map((party) => ({
        updateOne: {
          filter: { _id: party._id, chairId: party.chairId, chairNppId: party.chairNppId },
          update: { $set: { chairNppId: null, updatedAt: now } },
        },
      })),
      { ordered: false }
    );
    for (const party of staleChairParties) party.chairNppId = null;
  }

  const notificationInputs: NotificationInput[] = [];

  const nationalCandidateInserts: NationalPartyCandidate[] = [];
  const nationalCandidateOps: AnyBulkWriteOperation<NationalPartyCandidate>[] = [];
  const nationalVoteOps: AnyBulkWriteOperation<NationalPartyVote>[] = [];
  const caucusCandidateInserts: CaucusChairCandidate[] = [];
  const caucusVoteOps: AnyBulkWriteOperation<CaucusChairVote>[] = [];
  const caucusMembershipOps: AnyBulkWriteOperation<CaucusMembership>[] = [];
  const nppActionOps: AnyBulkWriteOperation<NPP>[] = [];
  const relationshipOps: AnyBulkWriteOperation<NPPRelationship>[] = [];
  const refreshCaucusIds = new Set<string>();
  const pendingProfileByNpp = new Map<string, NppPoliticalProfile>();
  const endorsementKeys = new Set<string>();
  const endorsementCounts = new Map<string, number>();

  for (const npp of context.npps) {
    if (!nppActsThisTurn(npp._id, currentTurn)) continue;
    const party = context.partyById.get(npp.party);
    const canonicalId = canonicalPartyId(party ?? null);
    if (!party || !canonicalId) {
      result.skipped++;
      continue;
    }
    const rule = terenaLeadershipRule(canonicalId);
    if (!rule) {
      result.skipped++;
      continue;
    }
    const profile = normalizeProfile(npp.politicalProfile, npp);
    if (
      profile.lastPoliticalActionTurn != null &&
      currentTurn - profile.lastPoliticalActionTurn < ACTION_COOLDOWN
    ) {
      result.skipped++;
      continue;
    }
    if ((npp.actionPoints ?? 0) < 1) {
      result.skipped++;
      continue;
    }

    let acted = false;
    let profileNext = profile;
    let nextFactionId: ObjectId | undefined;
    const facts = nppFacts(npp, context, canonicalId);
    const weight = terenaLeadershipVoteWeight(canonicalId, facts);
    const voteEligible = weight.eligible ? weight.weight : 0;
    const nationalElection = context.nationalByParty.get(npp.party);

    if (nationalElection && voteEligible > 0) {
      const electionKey = nationalElection._id.toString();
      const candidates = context.nationalCandidatesByElection.get(electionKey) ?? [];
      const existingVote = context.nationalVoteByVoter.get(`${electionKey}:${npp._id.toString()}`);
      const existingVoteStillActive =
        !!existingVote &&
        candidates.some((candidate) => candidate.characterId.toString() === existingVote);
      const isIncumbentChair = nppHoldsPartyChair(party, npp._id);
      const ownCandidacy = candidates.some((candidate) => candidate.characterId.equals(npp._id));
      const eligibility = terenaLeadershipCandidateEligibility(canonicalId, {
        member: true,
        nominationCount: 1,
      });
      const wantsToStand =
        !ownCandidacy &&
        eligibility.eligible &&
        (isIncumbentChair ||
          profile.ambitions.includes("party_leadership") ||
          npp.personality.ambition >= 58);
      const shouldStand =
        wantsToStand &&
        (isIncumbentChair ||
          candidates.length < 2 ||
          (profile.ambitions.includes("party_leadership") && candidates.length < 4));

      if (shouldStand) {
        const candidateId = new ObjectId();
        const candidateDoc: NationalPartyCandidate = {
          _id: candidateId,
          electionId: nationalElection._id,
          characterId: npp._id,
          characterName: npp.name,
          partyId: npp.party,
          countryId: "TER",
          position: "chair",
          enteredAt: now,
          status: "active",
          isNpp: true,
          nppId: npp._id,
          endorsements: [],
        };
        nationalCandidateInserts.push(candidateDoc);
        const list = context.nationalCandidatesByElection.get(electionKey) ?? [];
        list.push(candidateDoc);
        context.nationalCandidatesByElection.set(electionKey, list);
        profileNext = remember(
          profile,
          {
            turn: currentTurn,
            kind: "leadership_candidacy",
            summary: `Declared for chair of ${party.name}.`,
            candidateId: npp._id.toString(),
            electionId: nationalElection._id.toString(),
          },
          currentTurn
        );
        acted = true;
        result.candidacies++;
      } else if (!ownCandidacy && candidates.length > 0 && !existingVoteStillActive) {
        const candidatePolicies = new Map<string, NPP["policies"] | undefined>();
        const candidateFactions = new Map<string, ObjectId | null | undefined>();
        for (const candidate of candidates) {
          const id = candidate.characterId.toString();
          if (candidate.isNpp || candidate.nppId) {
            const row = context.nppById.get(candidate.nppId?.toString() ?? id);
            if (row) {
              candidatePolicies.set(id, row.policies);
              candidateFactions.set(id, row.factionId);
            }
          } else {
            const character = context.characterById.get(id);
            if (character) {
              candidatePolicies.set(id, character.policies as NPP["policies"]);
              candidateFactions.set(id, character.factionId);
            }
          }
        }
        const voterFactionId =
          context.membershipByMember.get(`npp:${npp._id}`)?.caucusId.toString() ??
          npp.factionId?.toString() ??
          null;
        const endorsements = candidates.flatMap((candidate) =>
          (candidate.endorsements ?? []).map((row) => ({
            candidateId: candidate.characterId.toString(),
            source: row.source,
            endorserId: row.endorserId ?? row.id,
          }))
        );
        const ownCandidate = candidates.some((candidate) => candidate.characterId.equals(npp._id));
        const choice = ownCandidate
          ? { candidateId: npp._id.toString(), reason: "Own candidacy" }
          : chooseNpcLeadershipCandidate({
              voter: {
                nppId: npp._id.toString(),
                policies: npp.policies,
                factionId: voterFactionId,
                partyInfluence: npp.politicalInfluence ?? 0,
                personality: npp.personality,
              },
              candidates: candidates.map((candidate) => ({
                candidateId: candidate.characterId.toString(),
                enteredAt: candidate.enteredAt.toISOString(),
                partyId: npp.party,
                policies: candidatePolicies.get(candidate.characterId.toString()),
                factionId:
                  candidateFactions.get(candidate.characterId.toString())?.toString() ?? null,
              })),
              endorsements,
              factionAgreement: (voterFaction, candidateFaction) => {
                const voterPositions = factionPositionsFor(voterFaction, context);
                const candidatePositions = factionPositionsFor(candidateFaction, context);
                if (!voterPositions || !candidatePositions) return null;
                let total = 0;
                for (const issueId of CANON_ISSUE_IDS) {
                  total += Math.abs(
                    (voterPositions[issueId] ?? 0) - (candidatePositions[issueId] ?? 0)
                  );
                }
                return clamp(1 - total / CANON_ISSUE_IDS.length / 2, 0, 1);
              },
            });
        if (choice.candidateId) {
          nationalVoteOps.push({
            updateOne: {
              filter: { electionId: nationalElection._id, voterId: npp._id },
              update: {
                $set: {
                  candidateId: new ObjectId(choice.candidateId),
                  votedAt: now,
                  voterWeight: voteEligible,
                  voterIsNpp: true,
                },
                $setOnInsert: { electionId: nationalElection._id, voterId: npp._id },
              },
              upsert: true,
            },
          });
          result.votes++;
          const chosen = candidates.find(
            (candidate) => candidate.characterId.toString() === choice.candidateId
          );
          if (chosen && choice.candidateId !== npp._id.toString()) {
            const existing = chosen.endorsements ?? [];
            const isAssembly = officeTypeOf(npp.currentOffice) === "terAssembly";
            const source: "assembly_caucus" | "npc" =
              isAssembly && canonicalId === "PARTY_NU" ? "assembly_caucus" : "npc";
            const endorserKey = `${chosen._id.toString()}:${
              source === "assembly_caucus" ? source : `npc:${npp._id.toString()}`
            }`;
            const already =
              endorsementKeys.has(endorserKey) ||
              existing.some(
                (row) =>
                  row.endorserId === npp._id.toString() ||
                  (source === "assembly_caucus" && row.source === source)
              );
            const count = endorsementCounts.get(chosen._id.toString()) ?? existing.length;
            if (!already && count < 12) {
              const endorsement = {
                id: new ObjectId().toHexString(),
                source,
                name: source === "assembly_caucus" ? `${party.name} Assembly caucus` : npp.name,
                endorserId: npp._id.toString(),
                weight: 0.05,
              };
              nationalCandidateOps.push({
                updateOne: {
                  filter: { _id: chosen._id },
                  update: { $push: { endorsements: endorsement } },
                },
              });
              endorsementKeys.add(endorserKey);
              endorsementCounts.set(chosen._id.toString(), count + 1);
              result.endorsements++;
            }
          }
          const entry: NppPoliticalMemory = {
            turn: currentTurn,
            kind: "leadership_vote",
            summary: chosen
              ? `Backed ${chosen.characterName} for ${party.name} chair.`
              : `Voted in the ${party.name} chair election.`,
            candidateId: choice.candidateId,
            electionId: nationalElection._id.toString(),
          };
          profileNext = remember(profile, entry, currentTurn);
          acted = true;
        }
      }
    }

    if (!acted) {
      const caucusElection = context.caucusesByParty
        .get(npp.party)
        ?.map((caucus) => ({
          caucus,
          election: context.caucusElectionByCaucus.get(caucus._id.toString()),
        }))
        .find((row) => !!row.election);
      if (caucusElection?.election) {
        const { caucus, election } = caucusElection;
        const member = context.membershipByMember.get(`npp:${npp._id}`);
        const inCaucus = member?.caucusId.equals(caucus._id);
        if (inCaucus) {
          const electionKey = election._id.toString();
          const candidates = context.caucusCandidatesByElection.get(electionKey) ?? [];
          const existingVote = context.caucusVoteByVoter.get(
            `${electionKey}:${npp._id.toString()}`
          );
          const existingVoteStillActive =
            !!existingVote &&
            candidates.some((candidate) => candidate.characterId.toString() === existingVote);
          const isChair = caucus.chairNppId?.equals(npp._id);
          const own = candidates.some((candidate) => candidate.characterId.equals(npp._id));
          const chairsOtherCaucus = context.caucuses.some(
            (row) => !row._id.equals(caucus._id) && row.chairNppId?.equals(npp._id)
          );
          const candidacy = terenaFactionChairCandidacyEligibility({
            activeMember: true,
            chairsOtherCaucus,
          });
          if (
            !own &&
            candidacy.eligible &&
            (isChair || profile.ambitions.includes("faction_leadership")) &&
            candidates.length < 3
          ) {
            const candidateId = new ObjectId();
            const candidateDoc: CaucusChairCandidate = {
              _id: candidateId,
              electionId: election._id,
              caucusId: caucus._id,
              characterId: npp._id,
              characterName: npp.name,
              status: "active",
              enteredAt: now,
              withdrawnAt: null,
              isNpp: true,
              nppId: npp._id,
              endorsements: [],
            };
            caucusCandidateInserts.push(candidateDoc);
            const list = context.caucusCandidatesByElection.get(electionKey) ?? [];
            list.push(candidateDoc);
            context.caucusCandidatesByElection.set(electionKey, list);
            profileNext = remember(
              profile,
              {
                turn: currentTurn,
                kind: "leadership_candidacy",
                summary: `Declared for chair of ${caucus.name}.`,
                candidateId: npp._id.toString(),
                electionId: election._id.toString(),
              },
              currentTurn
            );
            acted = true;
            result.candidacies++;
          } else if (!own && candidates.length > 0 && !existingVoteStillActive) {
            const p = knownPolicies(npp.policies);
            let chosen = candidates[0]!;
            let best = -Infinity;
            for (const candidate of candidates) {
              const candidatePolicy = candidate.isNpp
                ? context.nppById.get(candidate.characterId.toString())?.policies
                : context.characterById.get(candidate.characterId.toString())?.policies;
              const candidateKnown = knownPolicies(candidatePolicy as NPP["policies"] | undefined);
              const score =
                p && candidateKnown
                  ? politicianCompatibility(p, candidateKnown) +
                    Math.min(0.5, (candidate.endorsements?.length ?? 0) * 0.05)
                  : (candidate.endorsements?.length ?? 0);
              if (score > best) {
                best = score;
                chosen = candidate;
              }
            }
            caucusVoteOps.push({
              updateOne: {
                filter: { electionId: election._id, voterId: npp._id },
                update: {
                  $set: {
                    candidateId: chosen.characterId,
                    voterWeight: 1,
                    voterIsNpp: true,
                    updatedAt: now,
                  },
                  $setOnInsert: {
                    electionId: election._id,
                    caucusId: caucus._id,
                    voterId: npp._id,
                    createdAt: now,
                  },
                },
                upsert: true,
              },
            });
            result.votes++;
            profileNext = remember(
              profile,
              {
                turn: currentTurn,
                kind: "leadership_vote",
                summary: `Voted in the ${caucus.name} chair election.`,
                candidateId: chosen.characterId.toString(),
                electionId: election._id.toString(),
              },
              currentTurn
            );
            acted = true;
          }
        }
      }
    }

    if (!acted) {
      const bestFaction = pickFaction(npp, context);
      const existingMembership = context.membershipByMember.get(`npp:${npp._id}`);
      const currentFactionId =
        existingMembership?.caucusId.toString() ?? npp.factionId?.toString() ?? null;
      const currentCaucusChair = context.caucuses.some(
        (row) => row._id.toString() === currentFactionId && row.chairNppId?.equals(npp._id)
      );
      const canSwitch =
        !currentCaucusChair &&
        (profile.lastFactionChangeTurn == null ||
          currentTurn - profile.lastFactionChangeTurn >= FACTION_CHANGE_COOLDOWN);
      if (
        bestFaction &&
        bestFaction._id.toString() !== currentFactionId &&
        canSwitch &&
        (currentFactionId === null || profile.factionLoyalty < 75)
      ) {
        if (currentFactionId) {
          caucusMembershipOps.push({
            updateOne: {
              filter: {
                caucusId: new ObjectId(currentFactionId),
                memberType: "npp",
                memberId: npp._id,
              },
              update: {
                $set: { status: "left", leftAt: now, role: "member", updatedAt: now },
              },
            },
          });
          refreshCaucusIds.add(currentFactionId);
        }
        const role = bestFaction.chairNppId?.equals(npp._id) ? "chair" : "member";
        caucusMembershipOps.push({
          updateOne: {
            filter: { caucusId: bestFaction._id, memberType: "npp", memberId: npp._id },
            update: {
              $set: {
                countryId: "TER",
                partyId: npp.party,
                role,
                status: "active",
                joinedAt: now,
                joinedAtTurn: currentTurn,
                leftAt: null,
                updatedAt: now,
              },
              $setOnInsert: {
                _id: new ObjectId(),
                caucusId: bestFaction._id,
                memberType: "npp",
                memberId: npp._id,
                invitedAt: null,
                complianceScore: -1,
                createdAt: now,
              },
            },
            upsert: true,
          },
        });
        nextFactionId = bestFaction._id;
        refreshCaucusIds.add(bestFaction._id.toString());
        profileNext = remember(
          profile,
          {
            turn: currentTurn,
            kind: currentFactionId ? "faction_switch" : "faction_join",
            summary: `${currentFactionId ? "Moved to" : "Joined"} ${bestFaction.name}.`,
            actorId: bestFaction._id.toString(),
          },
          currentTurn
        );
        profileNext.lastFactionChangeTurn = currentTurn;
        result.factionChanges++;
        acted = true;
      }
    }

    if (!acted) {
      const isAssembly = officeTypeOf(npp.currentOffice) === "terAssembly";
      const priority = profile.policyPriorities[0] ?? null;
      const priorityLabel = priority?.replace("ISS_", "").toLowerCase();
      const roll = hash(`${npp._id.toString()}:${currentTurn}:${priority ?? "none"}`) % 100;
      const bestFaction = pickFaction(npp, context);
      if (isAssembly && priority && context.openBills.length > 0 && roll < 34) {
        const bill =
          context.openBills[
            hash(`${npp._id.toString()}:${currentTurn}:bill`) % context.openBills.length
          ]!;
        profileNext = remember(
          profile,
          {
            turn: currentTurn,
            kind: "legislative_activity",
            summary: `Worked the Assembly agenda on "${bill.title}".`,
          },
          currentTurn
        );
        result.legislativeActivity++;
        result.activityRecords++;
        acted = true;
      } else if (priority && (roll < 67 || !bestFaction)) {
        profileNext = remember(
          profile,
          {
            turn: currentTurn,
            kind: "policy_advocacy",
            summary: isAssembly
              ? `Pressed the Assembly on ${priorityLabel}.`
              : `Pressed the party leadership on ${priorityLabel}.`,
          },
          currentTurn
        );
        result.activityRecords++;
        acted = true;
      } else if (bestFaction) {
        const isLeader = bestFaction.chairNppId?.equals(npp._id);
        profileNext = remember(
          profile,
          {
            turn: currentTurn,
            kind: "faction_organizing",
            summary: isLeader
              ? `Organized ${bestFaction.name} members around ${priorityLabel ?? "the faction platform"}.`
              : `Attended a ${bestFaction.name} organizing meeting.`,
            actorId: bestFaction._id.toString(),
          },
          currentTurn
        );
        refreshCaucusIds.add(bestFaction._id.toString());
        result.activityRecords++;
        acted = true;
      } else if (priority) {
        profileNext = remember(
          profile,
          {
            turn: currentTurn,
            kind: "policy_advocacy",
            summary: `Pressed the party leadership on ${priorityLabel}.`,
          },
          currentTurn
        );
        result.activityRecords++;
        acted = true;
      }
    }

    if (acted) {
      const nppKey = npp._id.toString();
      pendingProfileByNpp.set(nppKey, profileNext);
      nppActionOps.push({
        updateOne: {
          filter: { _id: npp._id, actionPoints: { $gte: 1 } },
          update: {
            $set: {
              politicalProfile: profileNext,
              updatedAt: now,
              ...(nextFactionId ? { factionId: nextFactionId } : {}),
            },
            $inc: { actionPoints: -1 },
          },
        },
      });
      // NPP political work still updates the native activity clock only when an action was applied.
      result.acted++;
    }
  }

  if (nationalCandidateInserts.length > 0) {
    await insertManyIgnoringDuplicateKey(
      nationalPartyCandidatesCollection(db),
      nationalCandidateInserts
    );
  }
  if (caucusCandidateInserts.length > 0) {
    await insertManyIgnoringDuplicateKey(
      caucusChairCandidatesCollection(db),
      caucusCandidateInserts
    );
  }
  if (nationalVoteOps.length > 0) {
    await nationalPartyVotesCollection(db).bulkWrite(nationalVoteOps, { ordered: false });
  }
  if (nationalCandidateOps.length > 0) {
    await nationalPartyCandidatesCollection(db).bulkWrite(nationalCandidateOps, { ordered: false });
  }
  if (caucusVoteOps.length > 0) {
    await caucusChairVotesCollection(db).bulkWrite(caucusVoteOps, { ordered: false });
  }
  if (caucusMembershipOps.length > 0) {
    await caucusMembershipsCollection(db).bulkWrite(caucusMembershipOps, { ordered: false });
  }
  for (const caucusId of refreshCaucusIds) {
    await refreshTerenaCaucusInfluence(db, new ObjectId(caucusId), now);
  }
  if (nppActionOps.length > 0) {
    await nppsCollection(db).bulkWrite(nppActionOps, { ordered: false });
  }

  // Settle accepted commitments from native receipts, breach overdue ones, and
  // let NPCs proactively offer new agreements from the updated relationship.
  const acceptedCommitmentReceipts = context.relationships.flatMap((relationship) =>
    (relationship.commitments ?? [])
      .filter((item) => item.status === "accepted")
      .map((item) => ({ relationship, commitment: item }))
  );
  const receiptCharacterIds = new Map<string, ObjectId>();
  const receiptNppIds = new Map<string, ObjectId>();
  const receiptActions = new Set<
    (typeof COMMITMENT_FULFILLMENT_ACTIONS)[keyof typeof COMMITMENT_FULFILLMENT_ACTIONS][number]
  >();
  let earliestOfferTurn = Infinity;
  let latestDeadlineTurn = -Infinity;
  for (const { relationship, commitment } of acceptedCommitmentReceipts) {
    receiptCharacterIds.set(relationship.characterId.toString(), relationship.characterId);
    receiptNppIds.set(relationship.nppId.toString(), relationship.nppId);
    for (const action of COMMITMENT_FULFILLMENT_ACTIONS[commitment.kind]) {
      receiptActions.add(action);
    }
    earliestOfferTurn = Math.min(earliestOfferTurn, commitment.offeredTurn);
    latestDeadlineTurn = Math.max(latestDeadlineTurn, Math.min(commitment.dueTurn, currentTurn));
  }
  const fulfillmentLogs =
    acceptedCommitmentReceipts.length > 0 &&
    receiptActions.size > 0 &&
    latestDeadlineTurn >= earliestOfferTurn
      ? await capitalActionLogsCollection(db)
          .find(
            {
              characterId: { $in: [...receiptCharacterIds.values()] },
              nppId: { $in: [...receiptNppIds.values()] },
              action: { $in: [...receiptActions] },
              turn: { $gte: earliestOfferTurn, $lte: latestDeadlineTurn },
            },
            { projection: { characterId: 1, nppId: 1, action: 1, turn: 1 } }
          )
          .sort({ turn: 1 })
          .toArray()
      : [];
  const fulfillmentTurnsByKey = new Map<string, number[]>();
  for (const log of fulfillmentLogs) {
    const key = `${log.characterId.toString()}:${log.nppId.toString()}:${log.action}`;
    const turns = fulfillmentTurnsByKey.get(key) ?? [];
    turns.push(log.turn);
    fulfillmentTurnsByKey.set(key, turns);
  }
  const findReceiptTurn = (
    relationship: (typeof context.relationships)[number],
    commitment: (typeof acceptedCommitmentReceipts)[number]["commitment"]
  ): number | null => {
    let receiptTurn: number | null = null;
    const deadline = Math.min(commitment.dueTurn, currentTurn);
    for (const action of COMMITMENT_FULFILLMENT_ACTIONS[commitment.kind]) {
      const turns =
        fulfillmentTurnsByKey.get(
          `${relationship.characterId.toString()}:${relationship.nppId.toString()}:${action}`
        ) ?? [];
      for (const turn of turns) {
        if (turn < commitment.offeredTurn || turn > deadline) continue;
        if (receiptTurn == null || turn < receiptTurn) receiptTurn = turn;
      }
    }
    return receiptTurn;
  };
  const offerProfileByNpp = new Map(pendingProfileByNpp);
  const offerProfilesToWrite = new Set<string>();
  for (const relationship of context.relationships) {
    const npp = context.nppById.get(relationship.nppId.toString());
    if (!npp) continue;
    const nppKey = npp._id.toString();
    const profile = offerProfileByNpp.get(nppKey) ?? normalizeProfile(npp.politicalProfile, npp);
    const character = context.characterById.get(relationship.characterId.toString());
    let commitments = relationship.commitments ?? [];
    let trustScore = relationship.trustScore ?? 0;
    let affinityScore = relationship.affinityScore ?? 0;
    let changed = false;
    for (const row of commitments.filter(
      (item) => item.status === "offered" && currentTurn > item.dueTurn
    )) {
      commitments = commitments.map((item) =>
        item.id === row.id
          ? { ...item, status: "withdrawn" as const, resolvedTurn: item.dueTurn }
          : item
      );
      changed = true;
    }
    for (const row of commitments.filter((item) => item.status === "accepted")) {
      const receiptTurn = findReceiptTurn(relationship, row);
      const receipt = receiptTurn != null ? { turn: receiptTurn } : null;
      if (!receipt && currentTurn <= row.dueTurn) continue;
      const respondedTurn = row.respondedTurn ?? row.offeredTurn;
      const resolved = resolveInterpersonalCommitment({
        commitments,
        id: row.id,
        ownerCharacterId: relationship.characterId.toString(),
        nppId: npp._id.toString(),
        fulfilled: Boolean(receipt),
        turn: receipt ? Math.max(receipt.turn, respondedTurn) : row.dueTurn,
      });
      if (!resolved.ok) continue;
      commitments = resolved.commitments;
      trustScore = clamp(trustScore + resolved.scoreDelta.trust, -100, 100);
      affinityScore = clamp(affinityScore + resolved.scoreDelta.affinity, -100, 100);
      changed = true;
      if (character?.userId) {
        notificationInputs.push({
          userId: character.userId,
          type: "system",
          title: receipt
            ? `Agreement with ${npp.name} fulfilled`
            : `Agreement with ${npp.name} missed`,
          message: receipt
            ? `${npp.name} confirmed that the commitment was met.`
            : `${npp.name} recorded the commitment as breached after the due turn.`,
          metadata: {
            nppId: npp._id.toString(),
            commitmentId: row.id,
            recipientCharacterId: relationship.characterId.toString(),
          },
        });
      }
    }
    const canOffer =
      (profile.lastCommitmentOfferTurn == null ||
        currentTurn - profile.lastCommitmentOfferTurn >= COMMITMENT_OFFER_COOLDOWN) &&
      !commitments.some((row) => row.status === "offered" || row.status === "accepted") &&
      trustScore >= 2 &&
      affinityScore >= 0;
    let profileNext = profile;
    if (canOffer) {
      const hasLeadershipRace = context.nationalByParty.has(npp.party);
      const kind = pickCommitmentKind({
        hasLeadershipRace,
        office: officeTypeOf(npp.currentOffice),
        priorityIssue: profile.policyPriorities[0] ?? null,
      });
      const offered = offerInterpersonalCommitment({
        commitments,
        id: new ObjectId().toHexString(),
        ownerCharacterId: relationship.characterId.toString(),
        nppId: npp._id.toString(),
        kind,
        terms: commitmentTerms(kind, profile, profile.policyPriorities[0] ?? null),
        turn: currentTurn,
        dueTurn: currentTurn + 6,
        initiatedBy: "npp",
      });
      if (offered.ok) {
        commitments = offered.commitments;
        changed = true;
        profileNext = remember(
          profile,
          {
            turn: currentTurn,
            kind: "commitment_offer",
            summary: `Offered a ${kind.replace(/_/g, " ")} agreement.`,
            actorId: relationship.characterId.toString(),
          },
          currentTurn,
          { touchAction: false }
        );
        profileNext.lastCommitmentOfferTurn = currentTurn;
        offerProfileByNpp.set(nppKey, profileNext);
        offerProfilesToWrite.add(nppKey);
        if (character?.userId) {
          notificationInputs.push({
            userId: character.userId,
            type: "system",
            title: `${npp.name} proposed a political agreement`,
            message: `${npp.name} offered terms: ${offered.commitment.terms}`,
            metadata: {
              nppId: npp._id.toString(),
              commitmentId: offered.commitment.id,
              kind,
              recipientCharacterId: relationship.characterId.toString(),
            },
          });
        }
        result.commitmentOffers++;
      }
    }
    if (changed) {
      relationshipOps.push({
        updateOne: {
          filter: { _id: relationship._id },
          update: { $set: { commitments, trustScore, affinityScore, updatedAt: now } },
        },
      });
    }
  }
  if (relationshipOps.length > 0) {
    await nppRelationshipsCollection(db).bulkWrite(relationshipOps, { ordered: false });
  }
  if (offerProfilesToWrite.size > 0) {
    const offerNppOps: AnyBulkWriteOperation<NPP>[] = [];
    for (const nppKey of offerProfilesToWrite) {
      const profile = offerProfileByNpp.get(nppKey);
      const row = context.nppById.get(nppKey);
      if (!profile || !row) continue;
      offerNppOps.push({
        updateOne: {
          filter: { _id: row._id },
          update: { $set: { politicalProfile: profile, updatedAt: now } },
        },
      });
    }
    if (offerNppOps.length > 0) {
      await nppsCollection(db).bulkWrite(offerNppOps, { ordered: false });
    }
  }

  if (notificationInputs.length > 0) await createNotifications(notificationInputs, db);
  return result;
}
