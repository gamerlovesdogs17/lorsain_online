import { describe, expect, it } from "vitest";
import {
  chooseNpcLeadershipCandidate,
  tallyTerenaLeadershipVotes,
  terenaLeadershipCandidateEligibility,
  terenaLeadershipRule,
  terenaLeadershipVoteWeight,
} from "./leadership";

describe("Terena internal leadership rules", () => {
  it("uses distinct party rules for leadership and keeps nomination rules out of entry", () => {
    expect(terenaLeadershipRule("PARTY_LAB")?.electorate).toBe("members");
    expect(terenaLeadershipRule("PARTY_NU")?.caucusEndorsementShare).toBe(0.15);
    expect(terenaLeadershipRule("PARTY_CR")?.supporterLeadershipVote).toBe(false);
    expect(terenaLeadershipRule("PARTY_GRN")?.electorate).toBe("convention_delegates");
    expect(terenaLeadershipRule("PARTY_RL")?.provincialFloor).toBe(0.5);
    expect(terenaLeadershipRule("PARTY_PM")?.electorate).toBe("members");
    expect(terenaLeadershipRule("PARTY_UNKNOWN")).toBeNull();
    expect(
      terenaLeadershipCandidateEligibility("PARTY_PM", {
        member: true,
        provincialEndorsements: 0,
      })
    ).toEqual({ eligible: true });
    expect(
      terenaLeadershipCandidateEligibility("PARTY_NU", {
        member: true,
        assemblyCaucusEndorsementFraction: 0,
      })
    ).toEqual({ eligible: true });
  });

  it("requires seated convention delegates and keeps supporters out of leadership ballots", () => {
    expect(terenaLeadershipVoteWeight("PARTY_CR", { member: false })).toMatchObject({
      eligible: false,
    });
    expect(
      terenaLeadershipVoteWeight("PARTY_GRN", {
        member: true,
        delegate: false,
        provinceId: "VAL",
      })
    ).toMatchObject({ eligible: false });
    expect(
      terenaLeadershipVoteWeight("PARTY_GRN", {
        member: true,
        delegate: true,
        provinceId: "VAL",
      })
    ).toEqual({ eligible: true, weight: 1 });
  });

  it("weights Regional League provinces with a floor and fails closed without records", () => {
    const members = { VAL: 900, KOR: 50, FDV: 50 };
    expect(
      terenaLeadershipVoteWeight("PARTY_RL", {
        member: true,
        provinceId: "KOR",
        partyProvinceMembers: members,
        partyMemberTotal: 1000,
      })
    ).toEqual({ eligible: true, weight: 0.5 });
    expect(
      terenaLeadershipVoteWeight("PARTY_RL", {
        member: true,
        provinceId: "UNKNOWN",
        partyProvinceMembers: members,
        partyMemberTotal: 1000,
      })
    ).toMatchObject({ eligible: false });
  });

  it("tallies weighted ballots with National Union caucus endorsement influence", () => {
    const result = tallyTerenaLeadershipVotes({
      canonicalPartyId: "PARTY_NU",
      candidates: [
        {
          candidateId: "a",
          enteredAt: "2026-01-01T00:00:00.000Z",
          endorsements: [
            { id: "e1", source: "assembly_caucus", name: "Assembly caucus", weight: 1 },
          ],
        },
        { candidateId: "b", enteredAt: "2026-01-02T00:00:00.000Z" },
      ],
      ballots: [
        { voterId: "v1", candidateId: "a", weight: 1 },
        { voterId: "v2", candidateId: "b", weight: 1 },
        { voterId: "v1", candidateId: "a", weight: 1 },
      ],
    });
    expect(result.tallies.find((row) => row.candidateId === "a")?.voteWeight).toBe(1);
    expect(result.winnerCandidateId).toBe("a");
  });

  it("keeps unknown ideological positions unknown instead of treating them as centrist", () => {
    const abstain = chooseNpcLeadershipCandidate({
      voter: {
        nppId: "n1",
        partyInfluence: 10,
        personality: { loyalty: 50, ambition: 50, stubbornness: 50 },
      },
      candidates: [
        {
          candidateId: "c1",
          enteredAt: "2026-01-01T00:00:00.000Z",
          partyId: "1",
          policies: { economic: 0, social: 0 },
        },
      ],
      endorsements: [],
    });
    expect(abstain.candidateId).toBeNull();
    const endorsed = chooseNpcLeadershipCandidate({
      voter: {
        nppId: "n1",
        partyInfluence: 10,
        personality: { loyalty: 50, ambition: 50, stubbornness: 50 },
      },
      candidates: [
        {
          candidateId: "c1",
          enteredAt: "2026-01-01T00:00:00.000Z",
          partyId: "1",
          policies: { economic: 0, social: 0 },
        },
      ],
      endorsements: [{ candidateId: "c1", source: "faction", endorserId: "n2" }],
    });
    expect(endorsed.candidateId).toBe("c1");
  });
});
