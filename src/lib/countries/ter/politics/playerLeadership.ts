/**
 * Terena party-rule evaluation for player participation in internal chair
 * contests. One evaluator is shared by the vote route, the candidacy route and
 * the party headquarters read model so every surface applies the same rule.
 */
import type { Db } from "mongodb";
import type { Character } from "@/lib/db/types/character";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { caucusesCollection } from "@/lib/db/repositories/caucuses";
import { isTerenaCountry } from "../countryId";
import {
  terenaLeadershipCandidateEligibility,
  terenaLeadershipRule,
  terenaLeadershipVoteWeight,
  type LeadershipVoterFacts,
  type TerenaLeadershipRule,
} from "./leadership";
import canonParties from "../data/terena_parties.json";

type TerenaPartyShape = {
  name: string;
  countryId?: string;
  canonicalPartyId?: string | null;
  sequentialId?: number;
  chairId?: unknown;
};

type TerenaCharacterShape = Pick<
  Character,
  "_id" | "party" | "countryId" | "homeState" | "currentOffice"
>;

export function terenaCanonicalPartyId(party: {
  name?: string;
  canonicalPartyId?: string | null;
}): string | null {
  if (party.canonicalPartyId) return party.canonicalPartyId;
  if (!party.name) return null;
  return canonParties.parties.find((row) => row.name === party.name)?.id ?? null;
}

function officeTypeOf(office: TerenaCharacterShape["currentOffice"]): string {
  if (!office || typeof office !== "object" || !("type" in office)) return "";
  return String(office.type ?? "");
}

async function isGreenDelegate(
  db: Db,
  party: TerenaPartyShape,
  character: TerenaCharacterShape
): Promise<boolean> {
  if (officeTypeOf(character.currentOffice) === "terAssembly") return true;
  if (party.chairId != null && String(party.chairId) === character._id.toString()) {
    return true;
  }
  const partyId = String(party.sequentialId ?? "");
  if (!partyId) return false;
  const caucus = await caucusesCollection(db).findOne(
    {
      countryId: "TER",
      partyId,
      chairId: character._id,
      disbandedAt: null,
    },
    { projection: { _id: 1 } }
  );
  return Boolean(caucus);
}

async function loadProvinceMembership(
  db: Db,
  party: TerenaPartyShape,
  character: TerenaCharacterShape
): Promise<LeadershipVoterFacts> {
  const partyId = String(party.sequentialId ?? "");
  const [characterMembers, nppMembers] = await Promise.all([
    charactersCollection(db)
      .find(
        { countryId: "TER", party: partyId, retiredAt: { $exists: false } },
        { projection: { homeState: 1 } }
      )
      .toArray(),
    nppsCollection(db)
      .find(
        {
          countryId: "TER",
          party: partyId,
          retiredAt: null,
          isTechnocrat: { $ne: true },
        },
        { projection: { homeState: 1 } }
      )
      .toArray(),
  ]);
  const partyProvinceMembers: Record<string, number> = {};
  let partyMemberTotal = 0;
  for (const row of [...characterMembers, ...nppMembers]) {
    const province = typeof row.homeState === "string" ? row.homeState : "";
    if (!province) continue;
    partyProvinceMembers[province] = (partyProvinceMembers[province] ?? 0) + 1;
    partyMemberTotal += 1;
  }
  return {
    member: character.party === partyId,
    provinceId: character.homeState ?? null,
    partyProvinceMembers,
    partyMemberTotal,
  };
}

export interface TerenaPlayerChairParticipation {
  applicable: boolean;
  canonicalPartyId: string | null;
  rule: TerenaLeadershipRule | null;
  canVote: boolean;
  canRun: boolean;
  voteWeight: number;
  voteReason?: string;
  runReason?: string;
}

export async function evaluateTerenaPlayerChairParticipation(
  db: Db,
  party: TerenaPartyShape,
  character: TerenaCharacterShape
): Promise<TerenaPlayerChairParticipation> {
  if (!isTerenaCountry(party.countryId ?? character.countryId)) {
    return {
      applicable: false,
      canonicalPartyId: null,
      rule: null,
      canVote: true,
      canRun: true,
      voteWeight: 1,
    };
  }
  const canonicalPartyId = terenaCanonicalPartyId(party);
  const rule = canonicalPartyId ? terenaLeadershipRule(canonicalPartyId) : null;
  if (!canonicalPartyId || !rule) {
    return {
      applicable: true,
      canonicalPartyId,
      rule: null,
      canVote: false,
      canRun: false,
      voteWeight: 0,
      voteReason: "This party has no internal leadership rule registered.",
      runReason: "This party has no internal leadership rule registered.",
    };
  }
  const partyId = String(party.sequentialId ?? "");
  const member = character.party === partyId;
  const needsDelegate = rule.electorate === "convention_delegates";
  const needsProvince = rule.electorate === "provincial_weighted_members";
  const [delegate, provinceFacts] = await Promise.all([
    needsDelegate ? isGreenDelegate(db, party, character) : Promise.resolve(undefined),
    needsProvince ? loadProvinceMembership(db, party, character) : Promise.resolve(null),
  ]);
  const facts: LeadershipVoterFacts = needsProvince
    ? (provinceFacts ?? { member })
    : { member, ...(needsDelegate ? { delegate } : {}) };
  const weight = terenaLeadershipVoteWeight(canonicalPartyId, facts);
  const candidateEligibility = terenaLeadershipCandidateEligibility(canonicalPartyId, {
    member,
    nominationCount: needsDelegate ? (delegate ? 1 : 0) : 0,
  });
  return {
    applicable: true,
    canonicalPartyId,
    rule,
    canVote: weight.eligible && weight.weight > 0,
    canRun: candidateEligibility.eligible,
    voteWeight: weight.weight,
    ...(weight.reason ? { voteReason: weight.reason } : {}),
    ...(candidateEligibility.reason ? { runReason: candidateEligibility.reason } : {}),
  };
}

export function terenaPlayerChairApplies(input: {
  countryId?: string | null;
  position: string;
}): boolean {
  return input.position === "chair" && isTerenaCountry(input.countryId);
}
