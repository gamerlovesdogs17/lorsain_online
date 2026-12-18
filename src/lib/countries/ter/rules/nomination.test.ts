import { describe, expect, it } from "vitest";
import {
  terenaNominationGaps,
  terenaRegionalDelegateWeights,
  terenaLabourVotingRoll,
  TERENA_DEVELOPMENT_NOMINATION_POLICY,
  type TerenaNominationEvidence,
} from "./nomination";

const evidence = (partyId: string): TerenaNominationEvidence => ({
  partyId,
  candidateIdentity: "candidate",
  legallyEligible: true,
  authority: {
    partyId,
    receiptId: "native-authorization",
    policy: TERENA_DEVELOPMENT_NOMINATION_POLICY,
  },
  memberNominations: [],
  caucusSize: 110,
  caucusEndorsements: [],
  registeredSupporter: false,
  provincialEndorsements: [],
  provinceIds: Array.from({ length: 21 }, (_, i) => `province-${i}`),
});

describe("approved isolated native nomination rules", () => {
  it.each(["PARTY_LAB", "PARTY_GRN"])("requires an additional real member for %s", (party) => {
    const input = evidence(party);
    expect(
      terenaNominationGaps({
        ...input,
        memberNominations: [{ identity: "candidate", partyId: party, activeMember: true }],
      })
    ).not.toEqual([]);
    expect(
      terenaNominationGaps({
        ...input,
        memberNominations: [{ identity: "other", partyId: party, activeMember: true }],
      })
    ).toEqual([]);
    expect(terenaNominationGaps({ ...input, authority: null })).toContain(
      "Actual native party bylaw authorization is required"
    );
  });
  it("requires seventeen of a 110-member caucus and refuses duplicate endorsements", () => {
    const input = evidence("PARTY_NU");
    const endorsements = Array.from({ length: 17 }, (_, i) => ({
      identity: `member-${i}`,
      partyId: input.partyId,
      activeAssemblyMember: true,
    }));
    expect(terenaNominationGaps({ ...input, caucusEndorsements: endorsements })).toEqual([]);
    expect(
      terenaNominationGaps({
        ...input,
        caucusEndorsements: [...endorsements.slice(0, 16), endorsements[0]!],
      })
    ).not.toEqual([]);
  });
  it("keeps supporter registration and four distinct provincial endorsements substantive", () => {
    expect(terenaNominationGaps(evidence("PARTY_CR"))).not.toEqual([]);
    expect(terenaNominationGaps({ ...evidence("PARTY_CR"), registeredSupporter: true })).toEqual(
      []
    );
    const input = evidence("PARTY_PM");
    const provincialEndorsements = input.provinceIds
      .slice(0, 4)
      .map((provinceId) => ({ provinceId, organizationId: provinceId, partyId: input.partyId }));
    expect(terenaNominationGaps({ ...input, provincialEndorsements })).toEqual([]);
    expect(
      terenaNominationGaps({
        ...input,
        provincialEndorsements: Array(4).fill(provincialEndorsements[0]),
      })
    ).not.toEqual([]);
    expect(terenaNominationGaps({ ...evidence("PARTY_IND"), authority: null })).toEqual([]);
  });
  it("reconciles both Labour colleges without duplicating member identities", () => {
    const roll = terenaLabourVotingRoll(["a", "b", "c"], ["b"]);
    expect(roll).toHaveLength(3);
    expect(roll.reduce((sum, row) => sum + row.memberWeight, 0)).toBeCloseTo(0.8, 12);
    expect(roll.reduce((sum, row) => sum + row.unionWeight, 0)).toBeCloseTo(0.2, 12);
    expect(roll.reduce((sum, row) => sum + row.weight, 0)).toBeCloseTo(1, 12);
    expect(() => terenaLabourVotingRoll(["a"], [])).toThrow();
  });
  it("reconciles provincial weights while protecting a zero-membership province", () => {
    expect(terenaNominationGaps(evidence("PARTY_RL"))).toContain(
      "Actual native provincial nomination support is required"
    );
    const rows = evidence("PARTY_RL").provinceIds.map((provinceId, i) => ({
      provinceId,
      members: i,
      voteStrength: 20 - i,
    }));
    const weights = terenaRegionalDelegateWeights(rows);
    expect(weights.reduce((sum, row) => sum + row.weight, 0)).toBeCloseTo(1, 12);
    expect(weights.every((row) => row.weight >= 0.01)).toBe(true);
    expect(() =>
      terenaRegionalDelegateWeights(rows.map((row) => ({ ...row, members: 0 })))
    ).toThrow("denominators");
  });
});
