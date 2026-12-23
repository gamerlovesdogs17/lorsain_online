import { TERENA_DEVELOPMENT_NOMINATION_POLICY, terenaNominationRule } from "./nomination";
import type {
  TerenaNominationBallot,
  TerenaNominationCertification,
  TerenaNominationFrozenRoll,
} from "./nominationRolls";

export interface TerenaNominationAuthorization {
  policy: typeof TERENA_DEVELOPMENT_NOMINATION_POLICY;
  receiptId: string;
  electionId: string;
  nativePartyId: string;
  canonicalPartyId: string;
  authorizedBy: string;
  authorizedTurn: number;
  authorizedAt: string;
  delegateRoll?: TerenaNominationDelegateRoll;
  delegateRollHistory?: TerenaNominationDelegateRoll[];
  frozenRoll?: TerenaNominationFrozenRoll;
  ballots?: Record<string, TerenaNominationBallot>;
  certification?: TerenaNominationCertification;
}

export interface TerenaNominationDelegateRoll {
  receiptId: string;
  contestReceiptId: string;
  kind: "union" | "convention" | "provincial";
  authorizedBy: string;
  authorizedTurn: number;
  authorizedAt: string;
  delegates: { identity: string; provinceId: string }[];
}

export function terenaNominationDelegateRollNeedsReplacement(input: {
  roll?: TerenaNominationDelegateRoll;
  activeMemberIdentities: readonly string[];
  unionBackgroundIdentities?: readonly string[];
}): { needsReplacement: boolean; staleIdentities: string[] } {
  if (!input.roll) return { needsReplacement: true, staleIdentities: [] };
  const members = new Set(input.activeMemberIdentities);
  const unionMembers = new Set(input.unionBackgroundIdentities ?? []);
  const staleIdentities = input.roll.delegates
    .map((row) => row.identity)
    .filter(
      (identity) =>
        !members.has(identity) || (input.roll!.kind === "union" && !unionMembers.has(identity))
    );
  return { needsReplacement: staleIdentities.length > 0, staleIdentities };
}

/** Active party candidates must hold an actual certified nomination before the poll completes. */
export function terenaPresidentialBallotNomineeGaps(input: {
  candidates: readonly {
    id: string;
    party?: string | null;
    canonicalPartyId?: string | null;
    certifiedNomineeCandidateId?: string | null;
  }[];
}): string[] {
  if (!input.candidates.length) return ["The presidential ballot has no active candidates"];
  const gaps: string[] = [];
  for (const candidate of input.candidates) {
    if (!candidate.party || candidate.party === "independent") continue;
    if (!candidate.canonicalPartyId) {
      gaps.push(`Candidate ${candidate.id} has no certified party nomination`);
      continue;
    }
    if (candidate.certifiedNomineeCandidateId !== candidate.id) {
      gaps.push(
        `Party ${candidate.canonicalPartyId} has not certified candidate ${candidate.id} as its nominee`
      );
    }
  }
  return gaps;
}

export function buildTerenaNominationDelegateRoll(input: {
  contest: TerenaNominationAuthorization;
  chairDecision: TerenaNominationAuthorization;
  identities: readonly string[];
  members: readonly { identity: string; provinceId: string; canonicalUnionBackground: boolean }[];
  provinces: readonly string[];
  organizedProvinces: readonly string[];
}): TerenaNominationDelegateRoll {
  if (!terenaNominationAuthorizationCovers(input.contest, input.chairDecision))
    throw new Error("Delegate appointment requires existing native contest authority");
  const kind = ({ PARTY_LAB: "union", PARTY_GRN: "convention", PARTY_RL: "provincial" } as const)[
    input.contest.canonicalPartyId as "PARTY_LAB" | "PARTY_GRN" | "PARTY_RL"
  ];
  if (!kind) throw new Error("This canonical nomination method has no delegate college");
  if (!input.identities.length || new Set(input.identities).size !== input.identities.length)
    throw new Error("Delegate appointment requires distinct actual member identities");
  const members = new Map(input.members.map((row) => [row.identity, row]));
  const delegates = [...input.identities].sort().map((identity) => {
    const person = members.get(identity);
    if (
      !person ||
      !/^(npp|player):[a-f\d]{24}$/.test(identity) ||
      !input.provinces.includes(person.provinceId)
    )
      throw new Error("Delegate is not an active native party member in a known province");
    if (kind === "union" && (!identity.startsWith("npp:") || !person.canonicalUnionBackground))
      throw new Error(
        "Provisional union delegates require the approved canonical union background"
      );
    if (kind === "provincial" && !input.organizedProvinces.includes(person.provinceId))
      throw new Error("Provincial delegates require the existing native party organization");
    return { identity, provinceId: person.provinceId };
  });
  return {
    receiptId: input.chairDecision.receiptId,
    contestReceiptId: input.contest.receiptId,
    kind,
    authorizedBy: input.chairDecision.authorizedBy,
    authorizedTurn: input.chairDecision.authorizedTurn,
    authorizedAt: input.chairDecision.authorizedAt,
    delegates,
  };
}

/** Convening a contest does not appoint delegates, approve candidates or certify a ballot. */
export function buildTerenaNominationAuthorization(input: {
  receiptId: string;
  electionId: string;
  nativePartyId: string;
  canonicalPartyId: string;
  actorIdentity: string;
  chairIdentity: string | null;
  activeMember: boolean;
  turn: number;
  civilDate: string;
  pollDate: string;
  at: string;
}): TerenaNominationAuthorization {
  if (terenaNominationRule(input.canonicalPartyId).method === "none")
    throw new Error("Independent candidacy has no party nomination authority");
  if (!input.activeMember || !input.chairIdentity || input.actorIdentity !== input.chairIdentity)
    throw new Error("Nomination authorization requires the actual current party chair");
  if (
    !/^(npp|player):[a-f\d]{24}$/.test(input.actorIdentity) ||
    ![input.receiptId, input.electionId, input.nativePartyId].every((id) =>
      /^[a-f\d]{24}$/.test(id)
    ) ||
    !Number.isSafeInteger(input.turn) ||
    input.turn < 1 ||
    !Number.isFinite(Date.parse(input.at)) ||
    ![input.civilDate, input.pollDate].every(
      (date) =>
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(`${date}T00:00:00Z`)) &&
        new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date
    ) ||
    input.civilDate >= input.pollDate
  )
    throw new Error("Nomination authorization requires valid prospective native custody");
  return {
    policy: TERENA_DEVELOPMENT_NOMINATION_POLICY,
    receiptId: input.receiptId,
    electionId: input.electionId,
    nativePartyId: input.nativePartyId,
    canonicalPartyId: input.canonicalPartyId,
    authorizedBy: input.actorIdentity,
    authorizedTurn: input.turn,
    authorizedAt: input.at,
  };
}

export function terenaNominationAuthorizationCovers(
  authorization: TerenaNominationAuthorization | undefined,
  scope: { electionId: string; nativePartyId: string; canonicalPartyId: string }
) {
  return (
    !!authorization &&
    authorization.policy === TERENA_DEVELOPMENT_NOMINATION_POLICY &&
    authorization.electionId === scope.electionId &&
    authorization.nativePartyId === scope.nativePartyId &&
    authorization.canonicalPartyId === scope.canonicalPartyId &&
    /^[a-f\d]{24}$/.test(authorization.receiptId) &&
    /^(npp|player):[a-f\d]{24}$/.test(authorization.authorizedBy) &&
    Number.isSafeInteger(authorization.authorizedTurn) &&
    authorization.authorizedTurn > 0 &&
    Number.isFinite(Date.parse(authorization.authorizedAt))
  );
}
