import { describe, expect, it } from "vitest";
import {
  resolveTerenaSpeakerRound,
  scoreTerenaSpeakerCaucusNomination,
  scoreTerenaSpeakerVote,
  tallyTerenaSpeakerBallots,
  terenaSpeakerElectionTiming,
  terenaSpeakerMajority,
  terenaSpeakerQuorum,
  type TerenaSpeakerBallot,
  type TerenaSpeakerCandidateProfile,
  type TerenaSpeakerVoterProfile,
} from "./speakerElection";

const candidate = (
  identity: string,
  overrides: Partial<TerenaSpeakerCandidateProfile> = {}
): TerenaSpeakerCandidateProfile => ({
  identity,
  name: identity,
  party: "1",
  isNPP: true,
  influence: 50,
  favorability: 50,
  economic: -2,
  social: -1,
  ...overrides,
});

const voter = (
  identity: string,
  overrides: Partial<TerenaSpeakerVoterProfile> = {}
): TerenaSpeakerVoterProfile => ({
  identity,
  party: "1",
  economic: -2,
  social: -1,
  institutionalLoyalty: 60,
  factionLoyalty: 50,
  stubbornness: 40,
  ...overrides,
});

describe("Terena Speaker election arithmetic", () => {
  it("uses a majority of seats for quorum and a majority of votes cast for election", () => {
    expect(terenaSpeakerQuorum(420)).toBe(211);
    expect(terenaSpeakerQuorum(9)).toBe(5);
    expect(terenaSpeakerMajority(211)).toBe(106);
    expect(terenaSpeakerMajority(420)).toBe(211);
    expect(terenaSpeakerElectionTiming(115)).toEqual({
      nominationEndsTurn: 117,
      votingStartsTurn: 117,
      votingEndsTurn: 118,
      runoffEndsTurn: 119,
    });
  });

  it("elects on a majority of votes cast subject to quorum", () => {
    const result = resolveTerenaSpeakerRound({
      round: 1,
      candidateIds: ["a", "b"],
      votes: { a: 6, b: 5 },
      totalSeats: 11,
    });
    expect(result).toMatchObject({
      outcome: "elected",
      winnerCandidateId: "a",
      quorum: 6,
      ballotsCast: 11,
      quorumMet: true,
      majorityThreshold: 6,
    });
  });

  it("does not elect anyone when quorum is not met", () => {
    const result = resolveTerenaSpeakerRound({
      round: 1,
      candidateIds: ["a", "b"],
      votes: { a: 5, b: 0 },
      totalSeats: 11,
    });
    expect(result).toMatchObject({
      outcome: "no-quorum",
      quorum: 6,
      ballotsCast: 5,
      quorumMet: false,
    });
    expect(result.winnerCandidateId).toBeUndefined();
  });

  it("orders a runoff between the leading candidates and includes a tied second place", () => {
    const two = resolveTerenaSpeakerRound({
      round: 1,
      candidateIds: ["a", "b", "c"],
      votes: { a: 4, b: 4, c: 3 },
      totalSeats: 11,
    });
    expect(two.outcome).toBe("runoff");
    expect(two.runoffCandidateIds).toEqual(["a", "b"]);
    const tiedSecond = resolveTerenaSpeakerRound({
      round: 1,
      candidateIds: ["a", "b", "c", "d"],
      votes: { a: 4, b: 3, c: 3, d: 1 },
      totalSeats: 11,
    });
    expect(tiedSecond.outcome).toBe("runoff");
    expect(tiedSecond.runoffCandidateIds).toEqual(["a", "b", "c"]);
  });

  it("resolves a runoff majority and tie-breaks without inventing authority", () => {
    const majority = resolveTerenaSpeakerRound({
      round: 2,
      candidateIds: ["a", "b"],
      votes: { a: 7, b: 4 },
      totalSeats: 11,
    });
    expect(majority).toMatchObject({ outcome: "elected", winnerCandidateId: "a" });

    const previous = resolveTerenaSpeakerRound({
      round: 2,
      candidateIds: ["a", "b"],
      votes: { a: 3, b: 3 },
      totalSeats: 11,
      previousVotes: { a: 5, b: 4 },
    });
    expect(previous).toMatchObject({
      outcome: "tie-resolved",
      winnerCandidateId: "a",
      tieBreak: "highest first-round vote",
    });

    const senior = resolveTerenaSpeakerRound({
      round: 2,
      candidateIds: ["a", "b"],
      votes: { a: 3, b: 3 },
      totalSeats: 11,
      previousVotes: { a: 4, b: 4 },
      seniority: {
        a: { since: "2028-06-01T00:00:00.000Z", identity: "a" },
        b: { since: "2026-06-01T00:00:00.000Z", identity: "b" },
      },
    });
    expect(senior).toMatchObject({
      outcome: "tie-resolved",
      winnerCandidateId: "b",
      tieBreak: "longest continuous Assembly service",
    });

    const lot = resolveTerenaSpeakerRound({
      round: 2,
      candidateIds: ["b", "a"],
      votes: { a: 3, b: 3 },
      totalSeats: 11,
      previousVotes: { a: 3, b: 3 },
      seniority: {
        a: { since: null, identity: "a" },
        b: { since: null, identity: "b" },
      },
    });
    expect(lot).toMatchObject({
      outcome: "tie-resolved",
      winnerCandidateId: "a",
      tieBreak: "stable member identity (lot)",
    });
  });

  it("recounts only eligible voters and valid candidacies", () => {
    const ballots: Record<string, TerenaSpeakerBallot> = {
      "npp:1": { candidateId: "a", castBy: "npp", castTurn: 1, castAt: new Date(0) },
      "player:2": { candidateId: "b", castBy: "human", castTurn: 1, castAt: new Date(0) },
      "npp:3": { candidateId: "a", castBy: "npp", castTurn: 1, castAt: new Date(0) },
      "player:4": { candidateId: "gone", castBy: "human", castTurn: 1, castAt: new Date(0) },
    };
    const tally = tallyTerenaSpeakerBallots({
      ballots,
      eligibleVoters: new Set(["npp:1", "npp:3", "player:4"]),
      candidateIds: ["a", "b"],
    });
    expect(tally).toEqual({ votes: { a: 2, b: 0 }, ballotsCast: 2 });
  });
});

describe("Terena Speaker NPP decision inputs", () => {
  it("puts party affiliation and the caucus nominee first", () => {
    const own = scoreTerenaSpeakerVote({
      voter: voter("npp:1"),
      candidate: candidate("c1", { party: "1" }),
      voterPartyNominee: "c1",
    });
    const other = scoreTerenaSpeakerVote({
      voter: voter("npp:1"),
      candidate: candidate("c2", { party: "2", economic: 2, social: 1 }),
      voterPartyNominee: "c1",
    });
    expect(own).toBeGreaterThan(other);
  });

  it("reflects coalition ties, ideology, relationships and political standing", () => {
    const base = scoreTerenaSpeakerVote({
      voter: voter("npp:1"),
      candidate: candidate("c2", { party: "2", influence: 20, favorability: 20 }),
    });
    const coalition = scoreTerenaSpeakerVote({
      voter: voter("npp:1", { strategicPreference: "coalition_builder" }),
      candidate: candidate("c2", { party: "2", influence: 20, favorability: 20 }),
      coalitionPartners: ["2"],
    });
    expect(coalition).toBeGreaterThan(base);

    const principled = voter("npp:1", {
      party: "3",
      economic: -3,
      social: -3,
      strategicPreference: "principled_campaigner",
    });
    const close = scoreTerenaSpeakerVote({
      voter: principled,
      candidate: candidate("left", { party: "1", economic: -3, social: -3 }),
    });
    const distant = scoreTerenaSpeakerVote({
      voter: principled,
      candidate: candidate("right", { party: "2", economic: 3, social: 3 }),
    });
    expect(close).toBeGreaterThan(distant);

    const trusted = scoreTerenaSpeakerVote({
      voter: voter("npp:1", {
        party: "3",
        relationship: { trustScore: 60, affinityScore: 50 },
      }),
      candidate: candidate("human", { party: "3", isNPP: false, influence: 10, favorability: 40 }),
    });
    const distrusted = scoreTerenaSpeakerVote({
      voter: voter("npp:1", {
        party: "3",
        relationship: { trustScore: -60, affinityScore: -50 },
      }),
      candidate: candidate("human", { party: "3", isNPP: false, influence: 10, favorability: 40 }),
    });
    expect(trusted).toBeGreaterThan(distrusted);

    const standing = scoreTerenaSpeakerVote({
      voter: voter("npp:1", { party: "3" }),
      candidate: candidate("c2", { party: "2", influence: 90, favorability: 80 }),
    });
    const unknown = scoreTerenaSpeakerVote({
      voter: voter("npp:1", { party: "3" }),
      candidate: candidate("c2", { party: "2", influence: 10, favorability: 20 }),
    });
    expect(standing).toBeGreaterThan(unknown);
  });

  it("gives a party caucus incumbent a nomination advantage and reflects strategic preference", () => {
    const incumbent = scoreTerenaSpeakerCaucusNomination({
      influence: 10,
      favorability: 50,
      incumbent: true,
    });
    const challenger = scoreTerenaSpeakerCaucusNomination({
      influence: 10,
      favorability: 50,
      incumbent: false,
    });
    expect(incumbent).toBeGreaterThan(challenger);
    expect(
      scoreTerenaSpeakerCaucusNomination({
        influence: 10,
        favorability: 50,
        strategicPreference: "institutional_operator",
      })
    ).toBeGreaterThan(
      scoreTerenaSpeakerCaucusNomination({
        influence: 10,
        favorability: 50,
        strategicPreference: "principled_campaigner",
      })
    );
  });
});
