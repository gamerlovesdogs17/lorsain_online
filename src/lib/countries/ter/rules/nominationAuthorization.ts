import { TERENA_DEVELOPMENT_NOMINATION_POLICY, terenaNominationRule } from "./nomination";

export interface TerenaNominationAuthorization {
  policy: typeof TERENA_DEVELOPMENT_NOMINATION_POLICY;
  receiptId: string;
  electionId: string;
  nativePartyId: string;
  canonicalPartyId: string;
  authorizedBy: string;
  authorizedTurn: number;
  authorizedAt: string;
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
