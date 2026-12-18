import { describe, expect, it } from "vitest";
import {
  terenaNominationGaps,
  terenaRegionalDelegateWeights,
  terenaLabourVotingRoll,
  TERENA_DEVELOPMENT_NOMINATION_POLICY,
  type TerenaNominationEvidence,
  countTerenaNomination,
  terenaRegionalVotingRoll,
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
  it("counts the two Labour colleges exactly through the native ranked counter", () => {
    const roll = terenaLabourVotingRoll(["a", "b", "c"], ["b"]);
    expect(roll.map((row) => row.exactWeight)).toEqual([
      { numerator: "4", denominator: "15" },
      { numerator: "7", denominator: "15" },
      { numerator: "4", denominator: "15" },
    ]);
    const candidates = ["x", "y"].map((candidateIdentity) => ({
      ...evidence("PARTY_LAB"),
      candidateIdentity,
      memberNominations: [{ identity: "a", partyId: "PARTY_LAB", activeMember: true }],
    }));
    const submissions = [
      { identity: "a", preferences: ["x", "y"] },
      { identity: "b", preferences: ["y", "x"] },
      { identity: "c", preferences: ["x", "y"] },
    ];
    const result = countTerenaNomination(candidates, roll, submissions);
    expect(result.elected).toEqual(["x"]);
    expect(result.totalBallots).toBe(1);
    expect(result.ballotsCast).toBe(3);
    expect(result.ballotWeightUnit).toBe("college_share");
    expect(result.rounds[0].totals.x).toBeCloseTo(8 / 15, 10);
    expect(result.rounds[0].totals.y).toBeCloseTo(7 / 15, 10);
    expect(() =>
      countTerenaNomination(candidates, roll, [...submissions, submissions[0]!])
    ).toThrow();
    expect(() =>
      countTerenaNomination(candidates, roll, [{ identity: "outsider", preferences: ["x"] }])
    ).toThrow();
    const abstained = countTerenaNomination(candidates, roll, submissions.slice(0, 2));
    expect(abstained.abstentions).toBe(1);
    expect(abstained.totalBallots).toBeCloseTo(11 / 15, 10);
    expect(abstained.elected).toEqual(["y"]);
    expect(() =>
      countTerenaNomination(
        candidates.map((row) => ({ ...row, authority: null })),
        roll,
        submissions
      )
    ).toThrow();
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
    expect(weights.every((row) => BigInt(row.exactWeight.numerator) > BigInt(0))).toBe(true);
    expect(
      terenaRegionalDelegateWeights(
        rows.map((row) => ({ ...row, voteStrength: Number(`${row.voteStrength}e-8`) }))
      ).map((row) => row.weight)
    ).toEqual(weights.map((row) => row.weight));
    expect(() =>
      terenaRegionalDelegateWeights(rows.map((row) => ({ ...row, members: 0 })))
    ).toThrow("denominators");
  });
  it("splits each provincial share over authorized delegates and reserves empty provinces", () => {
    const provinces = evidence("PARTY_RL").provinceIds.map((provinceId) => ({
      provinceId,
      members: 1,
      voteStrength: 1,
    }));
    const result = terenaRegionalVotingRoll(provinces, [
      { identity: "one", provinceId: provinces[0]!.provinceId },
      { identity: "two", provinceId: provinces[0]!.provinceId },
      { identity: "three", provinceId: provinces[1]!.provinceId },
    ]);
    expect(result.roll.map((row) => row.exactWeight)).toEqual([
      { numerator: "1", denominator: "42" },
      { numerator: "1", denominator: "42" },
      { numerator: "1", denominator: "21" },
    ]);
    expect(result.unrepresentedProvinces).toHaveLength(19);
    expect(
      result.unrepresentedProvinces.reduce((sum, row) => sum + row.weight, 0) + 2 / 21
    ).toBeCloseTo(1, 12);
    expect(() =>
      terenaRegionalVotingRoll(provinces, [{ identity: "one", provinceId: "foreign" }])
    ).toThrow();
  });
});
