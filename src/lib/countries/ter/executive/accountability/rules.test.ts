import { describe, expect, it } from "vitest";
import { emptyConstitutionalOrder } from "../../rules/constitutionalOrder";
import { terenaEmergencyRule } from "../../rules/constitutionalLaw";
import {
  TERENA_IMPEACHMENT_ASSEMBLY_NUMERATOR,
  TERENA_RECALL_ASSEMBLY_NUMERATOR,
  tallyTerenaRecallNationalVote,
  tallyTerenaWeightedVotes,
  terenaEmergencyAssemblySeatsRequired,
  terenaEmergencyDelayTurns,
  terenaEmergencyExtensionDaysAllowed,
  terenaEmergencyMotionWindow,
  terenaEmergencyNppChoice,
  terenaEmergencySchedule,
  terenaImpeachmentAssemblyTimeline,
  terenaImpeachmentNppChoice,
  terenaImpeachmentRetryAfterTurn,
  terenaImpeachmentSeatsRequired,
  terenaPresidentialRemovalNppChoice,
  terenaRecallNationalNppChoice,
  terenaRecallNationalVoteTimeline,
  terenaRecallReferralTimeline,
  terenaRecallRetryAfterTurn,
  terenaRecallSeatsRequired,
} from "./rules";

describe("Terena constitutional accountability rules", () => {
  it("uses the three-fifths recall and two-thirds impeachment thresholds", () => {
    expect(TERENA_RECALL_ASSEMBLY_NUMERATOR).toBe(3);
    expect(TERENA_IMPEACHMENT_ASSEMBLY_NUMERATOR).toBe(2);
    expect(terenaRecallSeatsRequired(420)).toBe(252);
    expect(terenaRecallSeatsRequired(100)).toBe(60);
    expect(terenaRecallSeatsRequired(21)).toBe(13);
    expect(terenaRecallSeatsRequired(0)).toBe(0);
    expect(terenaImpeachmentSeatsRequired(420)).toBe(280);
    expect(terenaImpeachmentSeatsRequired(410)).toBe(274);
    expect(terenaImpeachmentSeatsRequired(100)).toBe(67);
    expect(terenaEmergencyAssemblySeatsRequired(420)).toBe(211);
    expect(terenaEmergencyAssemblySeatsRequired(21)).toBe(11);
    expect(terenaEmergencyAssemblySeatsRequired(20)).toBe(11);
  });

  it("schedules bounded referral, national vote, impeachment and retry windows", () => {
    expect(terenaRecallReferralTimeline(10)).toEqual({ votingEndsTurn: 13 });
    expect(terenaRecallNationalVoteTimeline(13)).toEqual({
      votingStartsTurn: 14,
      votingEndsTurn: 20,
    });
    expect(terenaImpeachmentAssemblyTimeline(10)).toEqual({ votingEndsTurn: 13 });
    expect(terenaRecallRetryAfterTurn(20)).toBe(32);
    expect(terenaImpeachmentRetryAfterTurn(20)).toBe(32);
    expect(() => terenaRecallReferralTimeline(0)).toThrow();
    expect(() => terenaImpeachmentAssemblyTimeline(-1)).toThrow();
  });

  it("tallies seat-weighted Assembly votes against the live roster denominator", () => {
    const voterSeats = [
      { identity: "npp:a", seats: 150 },
      { identity: "npp:b", seats: 120 },
      { identity: "player:c", seats: 50 },
      { identity: "npp:d", seats: 100 },
    ];
    const passed = tallyTerenaWeightedVotes({
      voterSeats,
      votes: {
        "npp:a": { choice: "for" },
        "npp:b": { choice: "for" },
        "player:c": { choice: "abstain" },
        "npp:d": { choice: "against" },
      },
      seatsRequired: 231,
    });
    expect(passed).toMatchObject({
      totalSeats: 420,
      seatsFor: 270,
      seatsAgainst: 100,
      seatsAbstain: 50,
      seatsNotVoting: 0,
      seatsRequired: 231,
      thresholdMet: true,
      ballotsFor: 2,
      ballotsAgainst: 1,
      ballotsAbstain: 1,
    });
    const short = tallyTerenaWeightedVotes({
      voterSeats,
      votes: {
        "npp:a": { choice: "for" },
        "npp:b": { choice: "against" },
        "player:c": { choice: "abstain" },
      },
      seatsRequired: 252,
    });
    expect(short).toMatchObject({
      totalSeats: 420,
      seatsFor: 150,
      seatsAgainst: 120,
      seatsAbstain: 50,
      seatsNotVoting: 100,
      thresholdMet: false,
    });
    expect(short.seatsFor + short.seatsAgainst + short.seatsAbstain + short.seatsNotVoting).toBe(
      short.totalSeats
    );

    const aggregated = tallyTerenaWeightedVotes({
      voterSeats: [
        { identity: "npp:a", seats: 2 },
        { identity: "npp:a", seats: 3 },
      ],
      votes: {
        "npp:a": { choice: "for" },
        "stale:not-seated": { choice: "for" },
      },
      seatsRequired: 4,
    });
    expect(aggregated).toMatchObject({
      totalSeats: 5,
      seatsFor: 5,
      thresholdMet: true,
      eligibleVoters: 1,
      votesCast: 1,
    });
  });

  it("approves a national recall only with a strict majority of valid votes", () => {
    expect(
      tallyTerenaRecallNationalVote({
        a: { choice: "remove", castTurn: 1 },
        b: { choice: "remove", castTurn: 1 },
        c: { choice: "retain", castTurn: 1 },
        d: { choice: "abstain", castTurn: 1 },
      })
    ).toEqual({
      removeVotes: 2,
      retainVotes: 1,
      abstainVotes: 1,
      validVotes: 3,
      totalVotes: 4,
      approved: true,
    });
    expect(
      tallyTerenaRecallNationalVote({
        a: { choice: "remove", castTurn: 1 },
        b: { choice: "retain", castTurn: 1 },
      }).approved
    ).toBe(false);
    expect(tallyTerenaRecallNationalVote({}).approved).toBe(false);
    expect(tallyTerenaRecallNationalVote({ a: { choice: "abstain", castTurn: 1 } }).approved).toBe(
      false
    );
  });

  it("maps emergency constitutional days to bounded turns and extensions", () => {
    const standard = terenaEmergencyRule(emptyConstitutionalOrder());
    expect(terenaEmergencyDelayTurns(14)).toBe(2);
    expect(terenaEmergencyDelayTurns(30)).toBe(4);
    expect(terenaEmergencyDelayTurns(0)).toBe(0);
    expect(terenaEmergencySchedule(10, standard)).toEqual({
      initialExpiresTurn: 12,
      confirmationDeadlineTurn: 14,
      extensionMaxDays: 30,
      extensionTurns: 4,
      confirmationVoteEndsTurn: 12,
    });
    expect(terenaEmergencyMotionWindow(10)).toEqual({ votingEndsTurn: 12 });
    expect(terenaEmergencyExtensionDaysAllowed(1, standard)).toBe(true);
    expect(terenaEmergencyExtensionDaysAllowed(30, standard)).toBe(true);
    expect(terenaEmergencyExtensionDaysAllowed(31, standard)).toBe(false);
    expect(terenaEmergencyExtensionDaysAllowed(0, standard)).toBe(false);
    expect(terenaEmergencyExtensionDaysAllowed(1.5, standard)).toBe(false);
    const broad = terenaEmergencyRule({
      ...emptyConstitutionalOrder(),
      emergencyPowers: "broad_executive_emergency",
    });
    expect(broad.confirmationRequired).toBe(false);
    expect(terenaEmergencyExtensionDaysAllowed(30, broad)).toBe(true);
    expect(terenaEmergencyExtensionDaysAllowed(31, broad)).toBe(false);
  });

  it("makes autonomous removal, impeachment and emergency preferences deterministic", () => {
    const opposition = {
      nppParty: "1",
      leaderParty: "5",
      nppStance: { economic: -4, social: -3 },
      leaderStance: { economic: 3, social: 2 },
      publicApproval: null,
    };
    const ally = {
      nppParty: "5",
      leaderParty: "5",
      nppStance: { economic: 3, social: 2 },
      leaderStance: { economic: 3, social: 2 },
      publicApproval: null,
    };
    expect(terenaPresidentialRemovalNppChoice(opposition)).toBe("remove");
    expect(terenaPresidentialRemovalNppChoice(ally)).toBe("retain");
    expect(terenaRecallNationalNppChoice(opposition)).toBe("remove");
    expect(terenaImpeachmentNppChoice(opposition)).toBe("for");
    expect(terenaImpeachmentNppChoice({ ...ally, misconductSeverity: 1 })).toBe("against");
    expect(
      terenaImpeachmentNppChoice({ ...opposition, publicApproval: 10, misconductSeverity: 1 })
    ).toBe("for");

    expect(terenaEmergencyNppChoice({ ...ally, kind: "confirm" })).toBe("for");
    expect(terenaEmergencyNppChoice({ ...opposition, kind: "confirm" })).toBe("against");
    expect(terenaEmergencyNppChoice({ ...ally, kind: "terminate" })).toBe("against");
    expect(terenaEmergencyNppChoice({ ...opposition, kind: "terminate" })).toBe("for");
    expect(terenaEmergencyNppChoice({ ...ally, kind: "extend", emergencyAgeTurns: 40 })).not.toBe(
      "against"
    );
    expect(
      terenaEmergencyNppChoice({
        ...ally,
        kind: "extend",
        requestedExtensionDays: 60,
        emergencyAgeTurns: 50,
      })
    ).toBe("against");
  });
});
