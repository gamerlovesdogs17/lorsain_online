import { describe, expect, it } from "vitest";
import { inspectTerenaNominationEvidence } from "./nominationApplication";
import { TERENA_DEVELOPMENT_NOMINATION_POLICY } from "./nomination";
import type { TerenaNominationSupport } from "./nominationSupport";

const candidate = `npp:${"1".repeat(24)}`;
const member = `npp:${"2".repeat(24)}`;
const receipt: TerenaNominationSupport = {
  receiptId: "3".repeat(24),
  identity: member,
  kind: "member",
  contestReceiptId: "contest",
  providedTurn: 29,
  providedAt: "2026-12-19T06:00:00Z",
};
function fixture(
  canonicalPartyId = "PARTY_LAB"
): Parameters<typeof inspectTerenaNominationEvidence>[0] {
  return {
    candidateIdentity: candidate,
    canonicalPartyId,
    contestReceiptId: "contest",
    filedTurn: 1,
    currentTurn: 29,
    legalEligibility: { eligible: true, gaps: [] as string[] },
    authorization: {
      policy: TERENA_DEVELOPMENT_NOMINATION_POLICY,
      receiptId: "contest",
      electionId: "election",
      nativePartyId: "party",
      canonicalPartyId,
      authorizedBy: member,
      authorizedTurn: 1,
      authorizedAt: "2026-12-19T06:00:00Z",
    },
    support: [receipt],
    members: [candidate, member],
    caucus: [candidate, member],
    organizations: [{ id: "org", provinceId: "FDV" }],
    provinceIds: ["FDV"],
    registeredSupporter: false,
  };
}

describe("native nomination evidence reconciliation", () => {
  it("counts each current member once and rejects stale or future receipts", () => {
    const base = fixture();
    const result = inspectTerenaNominationEvidence({ ...base, support: [receipt, receipt] });
    expect(result.entryEligible).toBe(true);
    expect(result.evidence.memberNominations).toHaveLength(1);
    expect(inspectTerenaNominationEvidence({ ...base, members: [candidate] }).entryEligible).toBe(
      false
    );
    for (const changed of [
      { ...receipt, contestReceiptId: "another-contest" },
      { ...receipt, providedTurn: 30 },
      { ...receipt, providedTurn: 0 },
    ])
      expect(inspectTerenaNominationEvidence({ ...base, support: [changed] }).entryEligible).toBe(
        false
      );
  });

  it("derives the eligible caucus from actual current identities rather than seat duplicates", () => {
    const base = fixture("PARTY_NU");
    const input = {
      ...base,
      caucus: [candidate, candidate, "former-member"],
      support: [{ ...receipt, identity: candidate, kind: "caucus" as const }],
    };
    const result = inspectTerenaNominationEvidence(input);
    expect(result.entryEligible).toBe(true);
    expect(result.evidence.caucusSize).toBe(1);
    expect(result.evidence.caucusEndorsements).toHaveLength(1);
    expect(inspectTerenaNominationEvidence({ ...input, caucus: [] }).entryEligible).toBe(false);
  });

  it("keeps an authorized institutional endorsement after its officer leaves, while requiring the organization", () => {
    const base = fixture("PARTY_RL");
    const input = {
      ...base,
      members: [candidate],
      support: [
        { ...receipt, kind: "provincial" as const, organizationId: "org", provinceId: "FDV" },
      ],
    };
    expect(inspectTerenaNominationEvidence(input).entryEligible).toBe(true);
    expect(inspectTerenaNominationEvidence({ ...input, organizations: [] }).entryEligible).toBe(
      false
    );
    expect(
      inspectTerenaNominationEvidence({ ...input, candidateIdentity: member }).entryEligible
    ).toBe(false);
    expect(
      inspectTerenaNominationEvidence({
        ...input,
        organizations: [{ id: "org", provinceId: "UNKNOWN" }],
        support: [{ ...receipt, kind: "provincial", organizationId: "org", provinceId: "UNKNOWN" }],
      }).evidence.provincialEndorsements
    ).toEqual([]);
  });

  it("does not infer Civic supporter registration from ordinary membership", () => {
    const result = inspectTerenaNominationEvidence(fixture("PARTY_CR"));
    expect(result.entryEligible).toBe(false);
    expect(result.gaps).toContain("Actual native supporter registration is required");
    expect(result.evidence.registeredSupporter).toBe(false);
  });

  it("keeps legal facts and exact contest authorization binding", () => {
    const base = fixture();
    expect(
      inspectTerenaNominationEvidence({ ...base, authorization: undefined }).entryEligible
    ).toBe(false);
    const result = inspectTerenaNominationEvidence({
      ...base,
      legalEligibility: { eligible: false, gaps: ["An operative legal disqualification applies"] },
    });
    expect(result.entryEligible).toBe(false);
    expect(result.gaps).toContain("An operative legal disqualification applies");
  });
});
