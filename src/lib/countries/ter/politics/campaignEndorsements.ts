/**
 * Bounded Terena NPC campaign endorsements.
 *
 * This is a narrow political-autonomy lane, independent of the broad
 * `nppAutonomyLevel` engine. NPCs use the same visible endorsement records,
 * candidate rules and phase semantics as player-arranged endorsements, but
 * decide from their own ideology, party ties and home province. The pass never
 * acts for a human character, never edits candidacies or ballots, and only
 * spends an NPP's existing action point after atomically claiming it.
 */
import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import type {
  Election,
  ElectionCandidate,
  NPP,
  NPPEndorsement,
  NppPoliticalProfile,
} from "@/lib/db/types";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { nppEndorsementsCollection } from "@/lib/db/repositories/nppEndorsements";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { nationalPartyElectionsCollection } from "@/lib/db/repositories/nationalPartyElections";
import { caucusChairElectionsCollection } from "@/lib/db/repositories/caucusChairElections";
import { nppActsThisTurn } from "@/lib/nppAutonomy/v6/rules/actionCadence";
import {
  getEndorsementTargetId,
  isSelfEndorsementCandidate,
  NPP_ENDORSEMENT_REEVALUATION_TURNS,
} from "@/lib/nppEndorsements";
import { politicianCompatibility } from "./rules";
import { normalizeProfile, remember } from "./activity";

export const TERENA_CAMPAIGN_ENDORSEMENT_TURN_CAP = 24;
export const TERENA_ENDORSEMENT_COOLDOWN_TURNS = 4;
export const TERENA_MAX_ACTIVE_ENDORSEMENTS_PER_NPP = 2;
export const TERENA_MAX_ENDORSEMENTS_PER_CANDIDATE = 8;
export const TERENA_MAX_ENDORSEMENTS_PER_ELECTION = 80;

export interface TerenaCampaignActivityResult {
  evaluated: number;
  created: number;
  skipped: number;
}

interface PolicyVector {
  economic?: number | null;
  social?: number | null;
}

export interface TerenaEndorsementScoreInput {
  nppPolicies?: PolicyVector | null;
  nppParty: string;
  nppHomeState?: string | null;
  candidatePolicies?: PolicyVector | null;
  candidateParty?: string | null;
  candidateHomeState?: string | null;
  electionState?: string | null;
  existingEndorsementsForCandidate?: number;
}

function knownPolicyVector(policies: PolicyVector | null | undefined): PolicyVector | null {
  if (!policies) return null;
  if (typeof policies.economic !== "number" || !Number.isFinite(policies.economic)) return null;
  if (typeof policies.social !== "number" || !Number.isFinite(policies.social)) return null;
  return { economic: policies.economic, social: policies.social };
}

/**
 * Deterministic 0..1 endorsement affinity. Returns null when the pair does not
 * meet the bar: same-party candidates get broad latitude; cross-party support
 * needs strong ideological agreement and a shared province. Existing support
 * is mildly discounted so endorsements do not pile onto one front-runner.
 */
export function terenaEndorsementScore(input: TerenaEndorsementScoreInput): number | null {
  const sameParty = input.candidateParty != null && input.candidateParty === input.nppParty;
  const nppPolicies = knownPolicyVector(input.nppPolicies);
  const candidatePolicies = knownPolicyVector(input.candidatePolicies);
  let compatibility = 0;
  if (nppPolicies && candidatePolicies) {
    compatibility = politicianCompatibility(
      nppPolicies as { economic: number; social: number },
      candidatePolicies as { economic: number; social: number }
    );
  } else if (!sameParty) {
    return null;
  }
  const homeMatch =
    input.nppHomeState != null &&
    input.candidateHomeState != null &&
    input.nppHomeState === input.candidateHomeState;
  const electionHomeMatch =
    input.nppHomeState != null &&
    input.electionState != null &&
    input.nppHomeState === input.electionState;
  const existing = Math.max(0, input.existingEndorsementsForCandidate ?? 0);
  const raw =
    0.55 * ((compatibility + 1) / 2) +
    (sameParty ? 0.35 : 0) +
    (homeMatch || electionHomeMatch ? 0.1 : 0) -
    Math.min(0.08, existing * 0.01);
  const threshold = sameParty ? 0.3 : 0.6;
  if (raw < threshold) return null;
  return Math.round(Math.min(1, Math.max(0, raw)) * 1000) / 1000;
}

function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619) >>> 0;
  }
  return value;
}

export async function isTerenaPoliticalAutonomyEnabled(db: Db): Promise<boolean> {
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { terenaPoliticalAutonomyEnabled: 1 } }
  );
  return state?.terenaPoliticalAutonomyEnabled !== false;
}

interface CandidateProfile {
  policies?: PolicyVector | null;
  party?: string | null;
  homeState?: string | null;
}

/**
 * Run at most one new endorsement per eligible acting NPP per turn. Each NPP
 * still acts on its ordinary staggered cadence and spends one native action
 * point. Active internal leadership contests take precedence over campaigns.
 */
export async function processTerenaCampaignActivity(
  db: Db,
  now: Date,
  currentTurn: number
): Promise<TerenaCampaignActivityResult> {
  const result: TerenaCampaignActivityResult = { evaluated: 0, created: 0, skipped: 0 };
  if (!Number.isFinite(now.getTime()) || !Number.isSafeInteger(currentTurn) || currentTurn < 1) {
    throw new Error("Invalid Terena campaign activity turn");
  }
  if (!(await isTerenaPoliticalAutonomyEnabled(db))) return result;

  const rawElections = await electionsCollection(db)
    .find(
      { countryId: "TER", status: "active" },
      {
        projection: {
          _id: 1,
          electionType: 1,
          state: 1,
          status: 1,
          startTurn: 1,
          primaryEndTurn: 1,
          endTurn: 1,
          terenaSpeakerElection: 1,
        },
      }
    )
    .toArray();
  const elections = (
    rawElections as Array<
      Pick<
        Election,
        "_id" | "electionType" | "state" | "status" | "startTurn" | "primaryEndTurn" | "endTurn"
      > & { terenaSpeakerElection?: unknown }
    >
  ).filter(
    (election) =>
      !election.terenaSpeakerElection && !/speaker/i.test(String(election.electionType ?? ""))
  );
  if (elections.length === 0) return result;
  const electionById = new Map(elections.map((election) => [election._id.toString(), election]));
  const electionIds = elections.map((election) => election._id);

  const [nationalLeadership, caucusLeadership, nppRows, candidateRows, activeEndorsementRows] =
    await Promise.all([
      nationalPartyElectionsCollection(db)
        .find(
          { countryId: "TER", position: "chair", status: "voting", endTurn: { $gte: currentTurn } },
          { projection: { partyId: 1 } }
        )
        .toArray(),
      caucusChairElectionsCollection(db)
        .find(
          { countryId: "TER", status: "voting", endTurn: { $gte: currentTurn } },
          { projection: { partyId: 1 } }
        )
        .toArray(),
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
        .limit(2000)
        .toArray(),
      electionCandidatesCollection(db)
        .find(
          { electionId: { $in: electionIds }, status: "active" },
          {
            projection: {
              _id: 1,
              electionId: 1,
              characterId: 1,
              characterName: 1,
              party: 1,
              status: 1,
              isNPP: 1,
              nppId: 1,
            },
          }
        )
        .limit(4000)
        .toArray(),
      nppEndorsementsCollection(db)
        .find(
          { electionId: { $in: electionIds }, isActive: true },
          { projection: { _id: 1, nppId: 1, electionId: 1, candidateId: 1, source: 1 } }
        )
        .limit(10_000)
        .toArray(),
    ]);

  if ((nppRows as unknown[]).length === 0 || (candidateRows as unknown[]).length === 0)
    return result;

  const npps = nppRows as unknown as Array<
    Pick<
      NPP,
      | "_id"
      | "name"
      | "party"
      | "homeState"
      | "policies"
      | "personality"
      | "currentOffice"
      | "factionId"
      | "actionPoints"
      | "politicalProfile"
    >
  >;
  const candidates = candidateRows as unknown as ElectionCandidate[];
  const nppById = new Map(npps.map((npp) => [npp._id.toString(), npp]));

  const characterCandidateIds = [
    ...new Set(
      candidates
        .filter((candidate) => !candidate.isNPP)
        .map((candidate) => candidate.characterId.toString())
    ),
  ];
  const characterRows = characterCandidateIds.length
    ? await charactersCollection(db)
        .find(
          { _id: { $in: candidates.filter((c) => !c.isNPP).map((c) => c.characterId) } },
          { projection: { policies: 1, party: 1, homeState: 1, name: 1, userId: 1 } }
        )
        .limit(4000)
        .toArray()
    : [];
  const characterById = new Map(
    (characterRows as Array<Record<string, unknown> & { _id: { toString(): string } }>).map(
      (row) => [row._id.toString(), row]
    )
  );

  const leadershipParties = new Set<string>();
  for (const row of [...nationalLeadership, ...caucusLeadership] as Array<{ partyId?: string }>) {
    if (row.partyId != null) leadershipParties.add(String(row.partyId));
  }

  const nppActiveCount = new Map<string, number>();
  const nppElectionActive = new Set<string>();
  const candidateCount = new Map<string, number>();
  const electionCount = new Map<string, number>();
  const activeByNppElection = new Map<string, Array<{ _id: ObjectId; candidateId: ObjectId }>>();
  for (const row of activeEndorsementRows as Array<{
    _id: ObjectId;
    nppId: { toString(): string };
    electionId: { toString(): string };
    candidateId: ObjectId;
  }>) {
    const nppId = row.nppId.toString();
    const electionId = row.electionId.toString();
    const candidateId = row.candidateId.toString();
    nppActiveCount.set(nppId, (nppActiveCount.get(nppId) ?? 0) + 1);
    nppElectionActive.add(`${nppId}:${electionId}`);
    candidateCount.set(
      `${electionId}:${candidateId}`,
      (candidateCount.get(`${electionId}:${candidateId}`) ?? 0) + 1
    );
    electionCount.set(electionId, (electionCount.get(electionId) ?? 0) + 1);
    const key = `${nppId}:${electionId}`;
    const list = activeByNppElection.get(key) ?? [];
    list.push({ _id: row._id, candidateId: row.candidateId });
    activeByNppElection.set(key, list);
  }

  const candidatesByElection = new Map<string, ElectionCandidate[]>();
  const candidateProfiles = new Map<string, CandidateProfile>();
  for (const candidate of candidates) {
    const key = candidate.electionId.toString();
    const list = candidatesByElection.get(key) ?? [];
    list.push(candidate);
    candidatesByElection.set(key, list);
    if (candidate.isNPP) {
      const npp = nppById.get((candidate.nppId ?? candidate.characterId).toString());
      candidateProfiles.set(candidate._id.toString(), {
        policies: npp?.policies,
        party: npp?.party ?? candidate.party,
        homeState: npp?.homeState,
      });
    } else {
      const character = characterById.get(candidate.characterId.toString());
      candidateProfiles.set(candidate._id.toString(), {
        policies: (character?.policies as PolicyVector | undefined) ?? null,
        party: (character?.party as string | undefined) ?? candidate.party,
        homeState: (character?.homeState as string | undefined) ?? null,
      });
    }
  }

  const sortedElections = [...elections].sort((a, b) => {
    const aEnd = a.endTurn ?? Number.MAX_SAFE_INTEGER;
    const bEnd = b.endTurn ?? Number.MAX_SAFE_INTEGER;
    return aEnd - bEnd || a._id.toString().localeCompare(b._id.toString());
  });

  const actingNpps = npps
    .filter((npp) => {
      if (!nppActsThisTurn(npp._id, currentTurn)) return false;
      if ((npp.actionPoints ?? 0) < 1) return false;
      if (leadershipParties.has(npp.party)) return false;
      return true;
    })
    .sort(
      (a, b) =>
        hash(`${a._id.toString()}:${currentTurn}`) - hash(`${b._id.toString()}:${currentTurn}`) ||
        a._id.toString().localeCompare(b._id.toString())
    );

  interface PlannedEndorsement {
    npp: (typeof actingNpps)[number];
    profile: NppPoliticalProfile;
    nextProfile: NppPoliticalProfile;
    election: (typeof sortedElections)[number];
    candidate: ElectionCandidate;
    score: number;
    candidateCountAtDecision: number;
  }
  const claimedElectionIds = new Set<string>();
  const planned: PlannedEndorsement[] = [];
  for (const npp of actingNpps) {
    if (planned.length >= TERENA_CAMPAIGN_ENDORSEMENT_TURN_CAP) break;
    const nppId = npp._id.toString();
    const profile: NppPoliticalProfile = normalizeProfile(npp.politicalProfile, npp as NPP);
    if (
      profile.lastPoliticalActionTurn != null &&
      currentTurn - profile.lastPoliticalActionTurn < TERENA_ENDORSEMENT_COOLDOWN_TURNS
    ) {
      result.skipped++;
      continue;
    }
    if ((nppActiveCount.get(nppId) ?? 0) >= TERENA_MAX_ACTIVE_ENDORSEMENTS_PER_NPP) {
      result.skipped++;
      continue;
    }
    result.evaluated++;

    let best: {
      election: (typeof sortedElections)[number];
      candidate: ElectionCandidate;
      score: number;
      candidateCountAtDecision: number;
    } | null = null;
    for (const election of sortedElections) {
      if (claimedElectionIds.has(election._id.toString())) continue;
      const electionId = election._id.toString();
      if (nppElectionActive.has(`${nppId}:${electionId}`)) continue;
      if ((electionCount.get(electionId) ?? 0) >= TERENA_MAX_ENDORSEMENTS_PER_ELECTION) continue;
      const electionCandidates = (candidatesByElection.get(electionId) ?? []).filter(
        (candidate) =>
          !isSelfEndorsementCandidate(npp as NPP, candidate) &&
          !(candidate.isNPP && candidate.nppId?.equals(npp._id))
      );
      for (const candidate of electionCandidates) {
        const targetId = getEndorsementTargetId(candidate).toString();
        const candidateKey = `${electionId}:${targetId}`;
        const existingForCandidate = candidateCount.get(candidateKey) ?? 0;
        if (existingForCandidate >= TERENA_MAX_ENDORSEMENTS_PER_CANDIDATE) continue;
        const candidateProfile = candidateProfiles.get(candidate._id.toString());
        const score = terenaEndorsementScore({
          nppPolicies: npp.policies,
          nppParty: npp.party,
          nppHomeState: npp.homeState,
          candidatePolicies: candidateProfile?.policies,
          candidateParty: candidateProfile?.party ?? candidate.party,
          candidateHomeState: candidateProfile?.homeState,
          electionState: election.state,
          existingEndorsementsForCandidate: existingForCandidate,
        });
        if (score == null) continue;
        if (
          best == null ||
          score > best.score ||
          (score === best.score && candidate._id.toString() < best.candidate._id.toString())
        ) {
          best = {
            election,
            candidate,
            score,
            candidateCountAtDecision: electionCandidates.length,
          };
        }
      }
    }
    if (!best) {
      result.skipped++;
      continue;
    }

    const targetId = getEndorsementTargetId(best.candidate);
    const electionId = best.election._id.toString();
    const nextProfile = remember(
      profile,
      {
        turn: currentTurn,
        kind: "campaign_endorsement",
        summary: `Endorsed ${best.candidate.characterName} in the ${best.election.electionType} race (${best.election.state}).`,
        candidateId: targetId.toString(),
        electionId,
      },
      currentTurn
    );

    planned.push({
      npp,
      profile,
      nextProfile,
      election: best.election,
      candidate: best.candidate,
      score: best.score,
      candidateCountAtDecision: best.candidateCountAtDecision,
    });
    claimedElectionIds.add(electionId);
    nppActiveCount.set(nppId, (nppActiveCount.get(nppId) ?? 0) + 1);
    nppElectionActive.add(`${nppId}:${electionId}`);
    candidateCount.set(
      `${electionId}:${targetId.toString()}`,
      (candidateCount.get(`${electionId}:${targetId.toString()}`) ?? 0) + 1
    );
    electionCount.set(electionId, (electionCount.get(electionId) ?? 0) + 1);
  }

  if (planned.length === 0) return result;

  // Claim all action points in one batch. A row whose action point was spent
  // concurrently is skipped; its profile marker is not stamped this turn.
  const claimResult = await nppsCollection(db).bulkWrite(
    planned.map((plan) => ({
      updateOne: {
        filter: { _id: plan.npp._id, actionPoints: { $gte: 1 } },
        update: {
          $inc: { actionPoints: -1 },
          $set: { politicalProfile: plan.nextProfile, updatedAt: now },
        },
      },
    })),
    { ordered: false }
  );
  if (claimResult.matchedCount === 0) {
    result.skipped += planned.length;
    return result;
  }
  const claimedIds = planned.map((plan) => plan.npp._id);
  const afterClaim = await nppsCollection(db)
    .find({ _id: { $in: claimedIds } }, { projection: { politicalProfile: 1 } })
    .toArray();
  const claimedThisTurn = new Map(
    afterClaim.map((row) => [
      row._id.toString(),
      row.politicalProfile?.lastPoliticalActionTurn === currentTurn,
    ])
  );
  const claimedPlans = planned.filter((plan) => claimedThisTurn.get(plan.npp._id.toString()));
  result.skipped += planned.length - claimedPlans.length;
  if (claimedPlans.length === 0) return result;

  const endorsementOps: AnyBulkWriteOperation<NPPEndorsement>[] = [];
  const staleIds: ObjectId[] = [];
  const seenStale = new Set<string>();
  for (const plan of claimedPlans) {
    const targetId = getEndorsementTargetId(plan.candidate);
    const key = `${plan.npp._id.toString()}:${plan.election._id.toString()}`;
    const existing = activeByNppElection.get(key) ?? [];
    const matching = existing.find((row) => row.candidateId.equals(targetId));
    const setFields = {
      nppName: plan.npp.name,
      candidateName: plan.candidate.characterName,
      candidateIsNPP: Boolean(plan.candidate.isNPP),
      source: "npc" as const,
      score: plan.score,
      candidateCountAtDecision: plan.candidateCountAtDecision,
      electionPhaseAtDecision:
        plan.election.primaryEndTurn != null && currentTurn <= plan.election.primaryEndTurn
          ? ("primary" as const)
          : ("general" as const),
      lastEvaluatedTurn: currentTurn,
      reevaluateAfterTurn: currentTurn + NPP_ENDORSEMENT_REEVALUATION_TURNS,
    };
    if (matching) {
      endorsementOps.push({
        updateOne: {
          filter: { _id: matching._id },
          update: {
            $set: setFields,
            $unset: {
              withdrawnAt: "",
              withdrawnReason: "",
              arrangedBy: "",
              arrangedByParty: "",
            },
          },
        },
      });
    } else {
      endorsementOps.push({
        insertOne: {
          document: {
            _id: new ObjectId(),
            nppId: plan.npp._id,
            electionId: plan.election._id,
            candidateId: targetId,
            ...setFields,
            isActive: true,
            createdAt: now,
          },
        },
      });
    }
    for (const row of existing) {
      if (matching ? row._id.equals(matching._id) : row.candidateId.equals(targetId)) continue;
      const staleKey = row._id.toString();
      if (seenStale.has(staleKey)) continue;
      seenStale.add(staleKey);
      staleIds.push(row._id);
    }
  }

  try {
    if (endorsementOps.length > 0) {
      await nppEndorsementsCollection(db).bulkWrite(endorsementOps, { ordered: false });
    }
    if (staleIds.length > 0) {
      await nppEndorsementsCollection(db).updateMany(
        { _id: { $in: staleIds }, isActive: true },
        {
          $set: {
            isActive: false,
            withdrawnAt: now,
            withdrawnReason: "switched",
          },
        }
      );
    }
  } catch (error) {
    await nppsCollection(db).bulkWrite(
      claimedPlans.map((plan) => ({
        updateOne: {
          filter: { _id: plan.npp._id },
          update: {
            $inc: { actionPoints: 1 },
            $set: { politicalProfile: plan.profile, updatedAt: now },
          },
        },
      })),
      { ordered: false }
    );
    throw error;
  }
  result.created += claimedPlans.length;
  return result;
}
