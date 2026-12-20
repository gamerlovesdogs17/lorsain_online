/**
 * Internal contest read models. Declared candidates include real NPC
 * candidacies. When ballots exist the support share comes from the recorded
 * weighted votes. Before any vote, the share is only an estimate from known
 * policy positions and stays blank for politicians whose positions are unknown.
 */
import type { Db, ObjectId } from "mongodb";
import { nationalPartyElectionsCollection } from "@/lib/db/repositories/nationalPartyElections";
import { nationalPartyCandidatesCollection } from "@/lib/db/repositories/nationalPartyCandidates";
import { nationalPartyVotesCollection } from "@/lib/db/repositories/nationalPartyVotes";
import { caucusChairElectionsCollection } from "@/lib/db/repositories/caucusChairElections";
import { caucusChairCandidatesCollection } from "@/lib/db/repositories/caucusChairCandidates";
import { caucusChairVotesCollection } from "@/lib/db/repositories/caucusChairVotes";
import { caucusesCollection } from "@/lib/db/repositories/caucuses";
import { caucusMembershipsCollection } from "@/lib/db/repositories/caucusMemberships";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { politicianCompatibility } from "./rules";

export interface ContestCandidateSupport {
  characterId: string;
  name: string;
  supportShare: number;
  topChoiceNpcs: number;
  enteredAt: string;
  isNpp: boolean;
  nppId: string | null;
  voteWeight: number;
}

export interface ContestSnapshot {
  electionId: string;
  kind: "national_chair" | "caucus_chair";
  caucusId?: string;
  caucusSlug?: string;
  caucusName?: string;
  position: string;
  endTurn: number;
  endTime: string;
  totalNppElectorate: number;
  votesCast: number;
  supportBasis: "votes" | "positions";
  candidates: ContestCandidateSupport[];
}

interface PolicyPosition {
  economic: number;
  social: number;
}

interface CandidateRow {
  characterId: ObjectId;
  characterName: string;
  enteredAt: Date;
  isNpp?: boolean;
  nppId?: ObjectId | null;
}

function knownPolicy(
  policies: { economic?: unknown; social?: unknown } | undefined
): PolicyPosition | null {
  if (!policies) return null;
  const economic = policies.economic;
  const social = policies.social;
  if (typeof economic !== "number" || !Number.isFinite(economic)) return null;
  if (typeof social !== "number" || !Number.isFinite(social)) return null;
  return { economic, social };
}

async function resolveCandidates(
  db: Db,
  args: {
    candidateRows: CandidateRow[];
    nppPolicies: Array<PolicyPosition | null>;
    voteRows: Array<{ voterId: ObjectId; candidateId: ObjectId; weight: number }>;
  }
): Promise<{ candidates: ContestCandidateSupport[]; votesCast: number }> {
  if (args.candidateRows.length === 0) return { candidates: [], votesCast: 0 };
  const characterIds = args.candidateRows
    .filter((row) => !row.isNpp && !row.nppId)
    .map((row) => row.characterId);
  const nppIds = args.candidateRows
    .map((row) => row.nppId ?? (row.isNpp ? row.characterId : null))
    .filter((id): id is ObjectId => !!id);
  const [characters, npps] = await Promise.all([
    characterIds.length
      ? charactersCollection(db)
          .find({ _id: { $in: characterIds } }, { projection: { policies: 1, name: 1 } })
          .toArray()
      : [],
    nppIds.length
      ? nppsCollection(db)
          .find({ _id: { $in: nppIds } }, { projection: { policies: 1, name: 1 } })
          .toArray()
      : [],
  ]);
  const policyById = new Map<string, PolicyPosition | null>();
  for (const character of characters) {
    policyById.set(character._id.toString(), knownPolicy(character.policies));
  }
  for (const npp of npps) {
    policyById.set(npp._id.toString(), knownPolicy(npp.policies));
  }
  const latestByVoter = new Map<string, { candidateId: string; weight: number }>();
  for (const vote of args.voteRows) {
    latestByVoter.set(vote.voterId.toString(), {
      candidateId: vote.candidateId.toString(),
      weight: vote.weight > 0 ? vote.weight : 1,
    });
  }
  const voteByCandidate = new Map<string, number>();
  for (const vote of latestByVoter.values()) {
    voteByCandidate.set(
      vote.candidateId,
      (voteByCandidate.get(vote.candidateId) ?? 0) + vote.weight
    );
  }
  const totalVotes = [...voteByCandidate.values()].reduce((sum, value) => sum + value, 0);

  const topChoiceCounts = new Map<string, number>();
  let knownVoters = 0;
  for (const nppPolicy of args.nppPolicies) {
    if (!nppPolicy) continue;
    knownVoters++;
    let bestId: string | null = null;
    let bestScore = -Infinity;
    for (const row of args.candidateRows) {
      const candidateId = row.nppId?.toString() ?? row.characterId.toString();
      const candidatePolicy = policyById.get(candidateId) ?? null;
      if (!candidatePolicy) continue;
      const score = politicianCompatibility(nppPolicy, candidatePolicy);
      if (score > bestScore) {
        bestScore = score;
        bestId = candidateId;
      }
    }
    if (bestId) topChoiceCounts.set(bestId, (topChoiceCounts.get(bestId) ?? 0) + 1);
  }

  const candidates = args.candidateRows
    .map((row) => {
      const candidateId = row.nppId?.toString() ?? row.characterId.toString();
      const actualWeight = voteByCandidate.get(candidateId) ?? 0;
      const topChoiceNpcs = topChoiceCounts.get(candidateId) ?? 0;
      const supportShare =
        totalVotes > 0
          ? Math.round((actualWeight / totalVotes) * 1000) / 10
          : knownVoters > 0
            ? Math.round((topChoiceNpcs / knownVoters) * 1000) / 10
            : 0;
      return {
        characterId: candidateId,
        name: row.characterName,
        supportShare,
        topChoiceNpcs,
        enteredAt: row.enteredAt.toISOString(),
        isNpp: Boolean(row.isNpp || row.nppId),
        nppId: row.nppId?.toString() ?? (row.isNpp ? candidateId : null),
        voteWeight: Math.round(actualWeight * 1000) / 1000,
      };
    })
    .sort((a, b) => b.supportShare - a.supportShare || a.name.localeCompare(b.name));
  return { candidates, votesCast: latestByVoter.size };
}

async function loadNppPolicies(
  db: Db,
  filter: Record<string, unknown>
): Promise<Array<PolicyPosition | null>> {
  const npps = await nppsCollection(db)
    .find(filter, { projection: { "policies.economic": 1, "policies.social": 1 } })
    .toArray();
  return npps.map((npp) => knownPolicy(npp.policies));
}

export async function loadNationalContest(
  db: Db,
  partyId: string
): Promise<ContestSnapshot | null> {
  const election = await nationalPartyElectionsCollection(db).findOne({
    countryId: "TER",
    partyId,
    position: "chair",
    status: "voting",
  });
  if (!election) return null;
  const [candidates, nppPolicies, votes] = await Promise.all([
    nationalPartyCandidatesCollection(db)
      .find(
        { electionId: election._id, status: "active" },
        {
          projection: {
            characterId: 1,
            characterName: 1,
            enteredAt: 1,
            isNpp: 1,
            nppId: 1,
          },
        }
      )
      .toArray(),
    loadNppPolicies(db, { countryId: "TER", party: partyId, retiredAt: null }),
    nationalPartyVotesCollection(db)
      .find(
        { electionId: election._id },
        { projection: { voterId: 1, candidateId: 1, voterWeight: 1 } }
      )
      .toArray(),
  ]);
  const support = await resolveCandidates(db, {
    candidateRows: candidates,
    nppPolicies,
    voteRows: votes.map((vote) => ({
      voterId: vote.voterId,
      candidateId: vote.candidateId,
      weight: vote.voterWeight ?? 1,
    })),
  });
  return {
    electionId: election._id.toString(),
    kind: "national_chair",
    position: "chair",
    endTurn: election.endTurn,
    endTime: election.endTime.toISOString(),
    totalNppElectorate: nppPolicies.length,
    votesCast: support.votesCast,
    supportBasis: support.votesCast > 0 ? "votes" : "positions",
    candidates: support.candidates,
  };
}

export async function loadCaucusContests(
  db: Db,
  partyId: string,
  caucusFilter: Record<string, unknown> = {}
): Promise<ContestSnapshot[]> {
  const caucuses = await caucusesCollection(db)
    .find({ countryId: "TER", partyId, disbandedAt: null, ...caucusFilter })
    .toArray();
  if (caucuses.length === 0) return [];
  const caucusById = new Map(caucuses.map((caucus) => [caucus._id.toString(), caucus]));
  const elections = await caucusChairElectionsCollection(db)
    .find({
      countryId: "TER",
      partyId,
      status: "voting",
      caucusId: { $in: caucuses.map((c) => c._id) },
    })
    .toArray();
  if (elections.length === 0) return [];
  const [candidates, memberships, votes] = await Promise.all([
    caucusChairCandidatesCollection(db)
      .find(
        { electionId: { $in: elections.map((election) => election._id) }, status: "active" },
        {
          projection: {
            electionId: 1,
            characterId: 1,
            characterName: 1,
            enteredAt: 1,
            isNpp: 1,
            nppId: 1,
          },
        }
      )
      .toArray(),
    caucusMembershipsCollection(db)
      .find(
        {
          caucusId: { $in: caucuses.map((c) => c._id) },
          memberType: "npp",
          status: "active",
        },
        { projection: { caucusId: 1, memberId: 1 } }
      )
      .toArray(),
    caucusChairVotesCollection(db)
      .find(
        { electionId: { $in: elections.map((election) => election._id) } },
        { projection: { electionId: 1, voterId: 1, candidateId: 1, voterWeight: 1 } }
      )
      .toArray(),
  ]);
  const nppIds = memberships.map((entry) => entry.memberId);
  const npps =
    nppIds.length > 0
      ? await nppsCollection(db)
          .find(
            { _id: { $in: nppIds }, retiredAt: null },
            { projection: { "policies.economic": 1, "policies.social": 1 } }
          )
          .toArray()
      : [];
  const nppPolicyById = new Map(npps.map((npp) => [npp._id.toString(), knownPolicy(npp.policies)]));
  const memberIdsByCaucus = new Map<string, string[]>();
  for (const membership of memberships) {
    const key = membership.caucusId.toString();
    const list = memberIdsByCaucus.get(key) ?? [];
    list.push(membership.memberId.toString());
    memberIdsByCaucus.set(key, list);
  }
  const snapshots: ContestSnapshot[] = [];
  for (const election of elections) {
    const caucus = caucusById.get(election.caucusId.toString());
    if (!caucus) continue;
    const electionCandidates = candidates
      .filter((candidate) => candidate.electionId.equals(election._id))
      .map((candidate) => ({
        characterId: candidate.characterId,
        characterName: candidate.characterName,
        enteredAt: candidate.enteredAt,
        isNpp: candidate.isNpp,
        nppId: candidate.nppId,
      }));
    const nppPolicies = (memberIdsByCaucus.get(caucus._id.toString()) ?? []).map(
      (id) => nppPolicyById.get(id) ?? null
    );
    const electionVotes = votes.filter((vote) => vote.electionId.equals(election._id));
    const support = await resolveCandidates(db, {
      candidateRows: electionCandidates,
      nppPolicies,
      voteRows: electionVotes.map((vote) => ({
        voterId: vote.voterId,
        candidateId: vote.candidateId,
        weight: vote.voterWeight ?? 1,
      })),
    });
    snapshots.push({
      electionId: election._id.toString(),
      kind: "caucus_chair",
      caucusId: caucus._id.toString(),
      caucusSlug: caucus.slug,
      caucusName: caucus.name,
      position: "chair",
      endTurn: election.endTurn,
      endTime: election.endTime.toISOString(),
      totalNppElectorate: nppPolicies.length,
      votesCast: support.votesCast,
      supportBasis: support.votesCast > 0 ? "votes" : "positions",
      candidates: support.candidates,
    });
  }
  return snapshots.sort((a, b) => (a.caucusName ?? "").localeCompare(b.caucusName ?? ""));
}
