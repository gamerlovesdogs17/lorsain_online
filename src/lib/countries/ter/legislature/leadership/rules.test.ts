import { describe, expect, it } from "vitest";
import {
  tallyTerenaLeadershipRound,
  terenaLeadershipEligibility,
  terenaLeadershipElectionTiming,
  terenaLeadershipPermissions,
  terenaWhipFollows,
  terenaWhipInfluence,
  type TerenaLeadershipDelegationMember,
} from "./rules";

const member = (
  overrides: Partial<TerenaLeadershipDelegationMember> = {}
): TerenaLeadershipDelegationMember => ({
  identity: "npp:one",
  name: "Member One",
  party: "1",
  partyName: "Labour Party",
  isNPP: true,
  nppId: "one",
  characterId: null,
  memberOfficeId: "office-one",
  constituencyId: "C001",
  seatsHeld: 1,
  suspended: false,
  retired: false,
  ...overrides,
});

describe("Terena Assembly leadership rules", () => {
  it("sets nomination and voting windows", () => {
    expect(terenaLeadershipElectionTiming(10)).toEqual({
      nominationEndsTurn: 12,
      votingEndsTurn: 14,
    });
    expect(terenaLeadershipElectionTiming(0)).toEqual({ nominationEndsTurn: 3, votingEndsTurn: 5 });
  });

  it("requires a seated, active, same-party delegation member", () => {
    expect(terenaLeadershipEligibility({ member: member(), party: "1" }).eligible).toBe(true);
    expect(terenaLeadershipEligibility({ member: null, party: "1" }).eligible).toBe(false);
    expect(
      terenaLeadershipEligibility({ member: member({ party: "2" }), party: "1" }).eligible
    ).toBe(false);
    expect(
      terenaLeadershipEligibility({ member: member({ seatsHeld: 0 }), party: "1" }).eligible
    ).toBe(false);
    expect(
      terenaLeadershipEligibility({ member: member({ suspended: true }), party: "1" }).eligible
    ).toBe(false);
    expect(
      terenaLeadershipEligibility({ member: member({ retired: true }), party: "1" }).eligible
    ).toBe(false);
  });

  it("elects a majority winner when quorum is met", () => {
    const result = tallyTerenaLeadershipRound({
      round: 1,
      candidateIds: ["c1", "c2"],
      ballots: { v1: { candidateId: "c1" }, v2: { candidateId: "c1" }, v3: { candidateId: "c2" } },
      eligibleVoterIdentities: ["v1", "v2", "v3", "v4"],
      totalDelegationSeats: 4,
      endedTurn: 10,
    });
    expect(result.quorum).toBe(3);
    expect(result.quorumMet).toBe(true);
    expect(result.outcome).toBe("elected");
    expect(result.winnerCandidateId).toBe("c1");
    expect(result.votes).toEqual({ c1: 2, c2: 1 });
  });

  it("rejects ballots from non-members and duplicate voter keys", () => {
    const result = tallyTerenaLeadershipRound({
      round: 1,
      candidateIds: ["c1"],
      ballots: { outsider: { candidateId: "c1" }, v1: { candidateId: "c1" } },
      eligibleVoterIdentities: ["v1", "v2", "v3"],
      totalDelegationSeats: 3,
      endedTurn: 10,
    });
    expect(result.ballotsCast).toBe(1);
    expect(result.quorumMet).toBe(false);
    expect(result.outcome).toBe("no-quorum");
  });

  it("opens a runoff between the top two when no candidate wins a majority", () => {
    const result = tallyTerenaLeadershipRound({
      round: 1,
      candidateIds: ["a", "b", "c"],
      ballots: {
        v1: { candidateId: "a" },
        v2: { candidateId: "b" },
        v3: { candidateId: "c" },
        v4: { candidateId: "c" },
      },
      eligibleVoterIdentities: ["v1", "v2", "v3", "v4", "v5"],
      totalDelegationSeats: 5,
      endedTurn: 10,
    });
    expect(result.outcome).toBe("runoff");
    expect(result.runoffCandidateIds).toEqual(["c", "a"]);
  });

  it("resolves a tied final round deterministically by candidate id", () => {
    const result = tallyTerenaLeadershipRound({
      round: 2,
      candidateIds: ["b", "a"],
      ballots: { v1: { candidateId: "a" }, v2: { candidateId: "b" } },
      eligibleVoterIdentities: ["v1", "v2", "v3"],
      totalDelegationSeats: 3,
      endedTurn: 12,
    });
    expect(result.outcome).toBe("elected");
    expect(result.winnerCandidateId).toBe("a");
    expect(result.tieBreak).toBe("candidate_id");
  });

  it("makes whip influence bounded and dependent on voter circumstances", () => {
    const base = {
      recommendation: "support" as const,
      loyalty: 50,
      discipline: 50,
      ideologicalDistance: 2,
      relationship: 20,
      politicalCircumstance: 0,
    };
    const low = terenaWhipInfluence({ ...base, loyalty: 10, discipline: 10 });
    const high = terenaWhipInfluence({ ...base, loyalty: 95, discipline: 95 });
    expect(high.followProbability).toBeGreaterThan(low.followProbability);
    expect(high.followProbability).toBeLessThanOrEqual(0.95);
    expect(low.followProbability).toBeGreaterThan(0);
    expect(
      terenaWhipInfluence({ ...base, recommendation: "oppose" }).supportScoreDelta
    ).toBeLessThan(0);
    expect(terenaWhipInfluence({ ...base, recommendation: "abstain" })).toEqual({
      followProbability: 0,
      supportScoreDelta: 0,
    });
    expect(terenaWhipFollows(base, 0.01)).toBe(true);
    expect(
      terenaWhipFollows({ ...base, loyalty: 0, discipline: 0, ideologicalDistance: 10 }, 0.99)
    ).toBe(false);
  });

  it("separates Floor Leader and Whip authorities", () => {
    expect(terenaLeadershipPermissions("floorLeader")).toMatchObject({
      legislativeStrategy: true,
      negotiations: true,
      issueWhipRecommendations: false,
    });
    expect(terenaLeadershipPermissions("whip")).toMatchObject({
      legislativeStrategy: false,
      issueWhipRecommendations: true,
      assessSupport: true,
    });
  });
});
