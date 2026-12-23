import { describe, expect, it } from "vitest";
import {
  TERENA_CENSURE_RETRY_COOLDOWN_TURNS,
  TERENA_CENSURE_THRESHOLD_NUMERATOR,
  tallyTerenaCensureVotes,
  terenaCensureNppChoice,
  terenaCensureRetryAfterTurn,
  terenaCensureSeatsRequired,
  terenaCensureTimeline,
} from "./rules";

describe("Terena ministerial censure rules", () => {
  it("requires 55 percent of all Assembly seats, matching the constitutional threshold", () => {
    expect(TERENA_CENSURE_THRESHOLD_NUMERATOR).toBe(55);
    expect(terenaCensureSeatsRequired(420)).toBe(231);
    expect(terenaCensureSeatsRequired(100)).toBe(55);
    expect(terenaCensureSeatsRequired(11)).toBe(7);
    expect(terenaCensureSeatsRequired(0)).toBe(0);
  });

  it("schedules a debate window and then a bounded voting window", () => {
    expect(terenaCensureTimeline(10)).toEqual({
      debateEndsTurn: 12,
      votingStartsTurn: 12,
      votingEndsTurn: 15,
    });
    expect(() => terenaCensureTimeline(0)).toThrow();
  });

  it("counts abstentions and absent members against removal", () => {
    const voterSeats = [
      { identity: "npp:a", seats: 150 },
      { identity: "npp:b", seats: 120 },
      { identity: "player:c", seats: 50 },
      { identity: "npp:d", seats: 100 },
    ];
    const exact = tallyTerenaCensureVotes({
      voterSeats,
      votes: {
        "npp:a": { choice: "censure" },
        "npp:b": { choice: "censure" },
        "player:c": { choice: "abstain" },
        "npp:d": { choice: "oppose" },
      },
    });
    expect(exact).toMatchObject({
      totalSeats: 420,
      seatsFor: 270,
      seatsAgainst: 100,
      seatsAbstain: 50,
      seatsNotVoting: 0,
      seatsRequired: 231,
      thresholdMet: true,
    });

    const short = tallyTerenaCensureVotes({
      voterSeats,
      votes: {
        "npp:a": { choice: "censure" },
        "npp:b": { choice: "oppose" },
        "player:c": { choice: "abstain" },
      },
    });
    expect(short).toMatchObject({
      seatsFor: 150,
      seatsAgainst: 120,
      seatsAbstain: 50,
      seatsNotVoting: 100,
      seatsRequired: 231,
      thresholdMet: false,
    });
    expect(short.seatsFor + short.seatsAgainst + short.seatsAbstain + short.seatsNotVoting).toBe(
      short.totalSeats
    );
  });

  it("aggregates multiple rows for one identity and ignores stale votes off the roster", () => {
    const tally = tallyTerenaCensureVotes({
      voterSeats: [
        { identity: "npp:a", seats: 2 },
        { identity: "npp:a", seats: 3 },
        { identity: "player:b", seats: 5 },
      ],
      votes: {
        "npp:a": { choice: "censure" },
        "npp:gone": { choice: "censure" },
      },
    });
    expect(tally.totalSeats).toBe(10);
    expect(tally.seatsFor).toBe(5);
    expect(tally.seatsNotVoting).toBe(5);
    expect(tally.seatsRequired).toBe(6);
    expect(tally.thresholdMet).toBe(false);
    expect(tally.eligibleVoters).toBe(2);
    expect(tally.votesCast).toBe(1);
  });

  it("casts autonomous NPP votes from party ties, ideology and public approval", () => {
    const loyal = terenaCensureNppChoice({
      nppParty: "5",
      nppStance: { economic: 2, social: 1 },
      targetParty: "5",
      targetStance: { economic: 2, social: 1 },
      presidentParty: "5",
      publicApproval: 55,
    });
    expect(loyal).toBe("oppose");

    const opposition = terenaCensureNppChoice({
      nppParty: "1",
      nppStance: { economic: -4, social: -3 },
      targetParty: "5",
      targetStance: { economic: 3, social: 2 },
      presidentParty: "5",
      publicApproval: 30,
    });
    expect(opposition).toBe("censure");

    const uncertain = terenaCensureNppChoice({
      nppParty: "3",
      nppStance: { economic: 0, social: 0 },
      targetParty: "5",
      targetStance: { economic: 0, social: 0 },
      presidentParty: "5",
      publicApproval: 50,
    });
    expect(uncertain).toBe("oppose");
    expect(
      terenaCensureNppChoice({
        nppParty: "3",
        targetParty: "5",
        presidentParty: "5",
        publicApproval: 50,
      })
    ).toBe("abstain");
  });

  it("applies a retry cooldown after a failed motion", () => {
    expect(TERENA_CENSURE_RETRY_COOLDOWN_TURNS).toBe(6);
    expect(terenaCensureRetryAfterTurn(20)).toBe(26);
  });
});
