/**
 * Internal contest read models. NPC support is a live snapshot computed from
 * actual eligible NPPs and declared player candidates; it never writes votes or
 * replaces the native election resolver.
 */
import type { Db, ObjectId } from "mongodb";
import { nationalPartyElectionsCollection } from "@/lib/db/repositories/nationalPartyElections";
import { nationalPartyCandidatesCollection } from "@/lib/db/repositories/nationalPartyCandidates";
import { caucusChairElectionsCollection } from "@/lib/db/repositories/caucusChairElections";
import { caucusChairCandidatesCollection } from "@/lib/db/repositories/caucusChairCandidates";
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
  candidates: ContestCandidateSupport[];
}

async function resolveCandidates(
  db: Db,
  args: {
    candidateRows: Array<{ characterId: ObjectId; characterName: string; enteredAt: Date }>;
    nppPolicies: Array<{ economic: number; social: number }>;
  }
): Promise<ContestCandidateSupport[]> {
  if (args.candidateRows.length === 0) return [];
  const characterIds = args.candidateRows.map((row) => row.characterId);
  const characters = await charactersCollection(db)
    .find({ _id: { $in: characterIds } }, { projection: { policies: 1, name: 1 } })
    .toArray();
  const policyById = new Map(
    characters.map((character) => [
      character._id.toString(),
      {
        economic: character.policies?.economic ?? 0,
        social: character.policies?.social ?? 0,
      },
    ])
  );
  const topChoiceCounts = new Map<string, number>();
  for (const npp of args.nppPolicies) {
    let bestId: string | null = null;
    let bestScore = -Infinity;
    for (const row of args.candidateRows) {
      const policy = policyById.get(row.characterId.toString()) ?? { economic: 0, social: 0 };
      const score = politicianCompatibility(npp, policy);
      if (score > bestScore) {
        bestScore = score;
        bestId = row.characterId.toString();
      }
    }
    if (bestId) topChoiceCounts.set(bestId, (topChoiceCounts.get(bestId) ?? 0) + 1);
  }
  const total = args.nppPolicies.length;
  return args.candidateRows
    .map((row) => {
      const topChoiceNpcs = topChoiceCounts.get(row.characterId.toString()) ?? 0;
      return {
        characterId: row.characterId.toString(),
        name: row.characterName,
        supportShare: total > 0 ? Math.round((topChoiceNpcs / total) * 1000) / 10 : 0,
        topChoiceNpcs,
        enteredAt: row.enteredAt.toISOString(),
      };
    })
    .sort((a, b) => b.supportShare - a.supportShare || a.name.localeCompare(b.name));
}

async function loadNppPolicies(
  db: Db,
  filter: Record<string, unknown>
): Promise<Array<{ economic: number; social: number }>> {
  const npps = await nppsCollection(db)
    .find(filter, { projection: { "policies.economic": 1, "policies.social": 1 } })
    .toArray();
  return npps.map((npp) => ({
    economic: npp.policies?.economic ?? 0,
    social: npp.policies?.social ?? 0,
  }));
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
  const [candidates, nppPolicies] = await Promise.all([
    nationalPartyCandidatesCollection(db)
      .find(
        { electionId: election._id, status: "active" },
        { projection: { characterId: 1, characterName: 1, enteredAt: 1 } }
      )
      .toArray(),
    loadNppPolicies(db, { countryId: "TER", party: partyId, retiredAt: null }),
  ]);
  const support = await resolveCandidates(db, { candidateRows: candidates, nppPolicies });
  return {
    electionId: election._id.toString(),
    kind: "national_chair",
    position: "chair",
    endTurn: election.endTurn,
    endTime: election.endTime.toISOString(),
    totalNppElectorate: nppPolicies.length,
    candidates: support,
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
  const candidates = await caucusChairCandidatesCollection(db)
    .find(
      { electionId: { $in: elections.map((election) => election._id) }, status: "active" },
      { projection: { electionId: 1, characterId: 1, characterName: 1, enteredAt: 1 } }
    )
    .toArray();
  const memberships = await caucusMembershipsCollection(db)
    .find(
      {
        caucusId: { $in: caucuses.map((c) => c._id) },
        memberType: "npp",
        status: "active",
      },
      { projection: { caucusId: 1, memberId: 1 } }
    )
    .toArray();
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
  const nppPolicyById = new Map(
    npps.map((npp) => [
      npp._id.toString(),
      { economic: npp.policies?.economic ?? 0, social: npp.policies?.social ?? 0 },
    ])
  );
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
      }));
    const nppPolicies = (memberIdsByCaucus.get(caucus._id.toString()) ?? [])
      .map((id) => nppPolicyById.get(id))
      .filter((policy): policy is { economic: number; social: number } => !!policy);
    const support = await resolveCandidates(db, {
      candidateRows: electionCandidates,
      nppPolicies,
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
      candidates: support,
    });
  }
  return snapshots.sort((a, b) => (a.caucusName ?? "").localeCompare(b.caucusName ?? ""));
}
