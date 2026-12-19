import { terenaNominationGaps, type TerenaNominationEvidence } from "./nomination";
import type { TerenaNominationAuthorization } from "./nominationAuthorization";
import type { TerenaNominationSupport } from "./nominationSupport";

export function inspectTerenaNominationEvidence(input: {
  candidateIdentity: string;
  canonicalPartyId: string;
  contestReceiptId?: string;
  filedTurn: number;
  currentTurn: number;
  legalEligibility: { eligible: boolean; gaps: readonly string[] };
  authorization?: TerenaNominationAuthorization;
  support: readonly TerenaNominationSupport[];
  members: readonly string[];
  caucus: readonly string[];
  organizations: readonly { id: string; provinceId: string }[];
  provinceIds: readonly string[];
  registeredSupporter: boolean;
}) {
  const members = new Set(input.members);
  const caucus = new Set(input.caucus.filter((identity) => members.has(identity)));
  const organizations = new Map(input.organizations.map((row) => [row.id, row.provinceId]));
  const authorization = input.authorization;
  const authorized =
    !!authorization &&
    authorization.canonicalPartyId === input.canonicalPartyId &&
    authorization.receiptId === input.contestReceiptId;
  const support = input.support.filter(
    (row) =>
      authorized &&
      row.contestReceiptId === authorization.receiptId &&
      /^(npp|player):[a-f\d]{24}$/.test(row.identity) &&
      /^[a-f\d]{24}$/.test(row.receiptId) &&
      Number.isSafeInteger(row.providedTurn) &&
      row.providedTurn >= input.filedTurn &&
      row.providedTurn <= input.currentTurn &&
      Number.isFinite(Date.parse(row.providedAt))
  );
  const evidence: TerenaNominationEvidence = {
    partyId: input.canonicalPartyId,
    candidateIdentity: input.candidateIdentity,
    legallyEligible: input.legalEligibility.eligible,
    authority: authorized
      ? {
          partyId: input.canonicalPartyId,
          receiptId: authorization.receiptId,
          policy: authorization.policy,
        }
      : null,
    memberNominations: [
      ...new Set(
        support
          .filter((row) => row.kind === "member" && members.has(row.identity))
          .map((row) => row.identity)
      ),
    ].map((identity) => ({ identity, partyId: input.canonicalPartyId, activeMember: true })),
    caucusSize: caucus.size,
    caucusEndorsements: [
      ...new Set(
        support
          .filter((row) => row.kind === "caucus" && caucus.has(row.identity))
          .map((row) => row.identity)
      ),
    ].map((identity) => ({
      identity,
      partyId: input.canonicalPartyId,
      activeAssemblyMember: true,
    })),
    registeredSupporter: input.registeredSupporter,
    provincialEndorsements: [
      ...new Map(
        support
          .filter(
            (row) =>
              row.kind === "provincial" &&
              row.identity !== input.candidateIdentity &&
              !!row.organizationId &&
              !!row.provinceId &&
              input.provinceIds.includes(row.provinceId) &&
              organizations.get(row.organizationId) === row.provinceId
          )
          .map((row) => [row.organizationId!, row])
      ).values(),
    ].map((row) => ({
      organizationId: row.organizationId!,
      provinceId: row.provinceId!,
      partyId: input.canonicalPartyId,
    })),
    provinceIds: input.provinceIds,
  };
  const gaps = [...new Set([...terenaNominationGaps(evidence), ...input.legalEligibility.gaps])];
  return { entryEligible: gaps.length === 0, gaps, evidence };
}
