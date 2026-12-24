import { describe, expect, it } from "vitest";
import { emptyConstitutionalOrder } from "../rules/constitutionalOrder";
import {
  TERENA_DIRECTIVE_MAX_ACTIVE,
  TERENA_REGULATION_REVIEW_TURNS,
  decideTerenaNpcMinisterAction,
  rankTerenaNpcMinisterCandidates,
  shouldDesignateTerenaNpcPriority,
  tallyTerenaChamberVotes,
  terenaCabinetFormationAllowsAppointment,
  terenaCabinetRemovalNeedsConfirmation,
  terenaCabinetVacancyReady,
  terenaExecutiveTextError,
  terenaRegulationNpcChoice,
  terenaRegulationReviewRule,
  terenaSeatThreshold,
  terenaTreatyNpcChoice,
  terenaTreatyProcedure,
  terenaTreatyTextError,
} from "./rules";

describe("Terena executive pure rules", () => {
  it("computes exact seat thresholds for constitutional fractions", () => {
    expect(TERENA_REGULATION_REVIEW_TURNS).toBe(8);
    expect(terenaSeatThreshold(420, 2 / 3)).toBe(280);
    expect(terenaSeatThreshold(420, 0.6666667)).toBe(280);
    expect(terenaSeatThreshold(420, 0.6)).toBe(252);
    expect(terenaSeatThreshold(420, 0.55)).toBe(231);
    expect(terenaSeatThreshold(420, 0.5)).toBe(210);
    expect(terenaSeatThreshold(0, 0.5)).toBe(0);
  });

  it("maps executive authority modes to regulation review", () => {
    const constrained = emptyConstitutionalOrder();
    expect(terenaRegulationReviewRule(constrained, "major_regulation")).toMatchObject({
      allowed: true,
      requiresAssemblyReview: true,
      immediateEffect: false,
      annulFraction: 0.5,
    });
    expect(terenaRegulationReviewRule(constrained, "minor_regulation")).toMatchObject({
      allowed: true,
      requiresAssemblyReview: true,
    });
    expect(terenaRegulationReviewRule(constrained, "directive")).toMatchObject({
      allowed: true,
      requiresAssemblyReview: false,
      immediateEffect: true,
    });

    const standard = {
      ...emptyConstitutionalOrder(),
      executiveAuthority: "standard_presidential" as const,
    };
    expect(terenaRegulationReviewRule(standard, "major_regulation")).toMatchObject({
      allowed: true,
      requiresAssemblyReview: false,
      immediateEffect: true,
    });
    expect(terenaRegulationReviewRule(standard, "minor_regulation")).toMatchObject({
      allowed: true,
      requiresAssemblyReview: false,
    });

    const assemblyDominant = {
      ...emptyConstitutionalOrder(),
      executiveAuthority: "assembly_dominant" as const,
    };
    expect(terenaRegulationReviewRule(assemblyDominant, "minor_regulation").allowed).toBe(false);
    expect(terenaRegulationReviewRule(assemblyDominant, "major_regulation")).toMatchObject({
      allowed: true,
      requiresAssemblyReview: true,
    });
  });

  it("validates executive text and treaty text bounds", () => {
    expect(
      terenaExecutiveTextError({
        title: "Service review",
        text: "Review service delivery within existing law.",
        legalBasis: "Constitution",
      })
    ).toBeNull();
    expect(
      terenaExecutiveTextError({
        title: "No",
        text: "Too short",
        legalBasis: "Constitution",
      })
    ).not.toBeNull();
    expect(
      terenaTreatyTextError({
        title: "Trade agreement",
        summary: "Reduces tariffs on selected goods.",
        partner: "Republic of Oria",
      })
    ).toBeNull();
    expect(
      terenaTreatyTextError({ title: "Trade", summary: "short", partner: "Oria" })
    ).not.toBeNull();
  });

  it("tallies seat-weighted chamber votes against the live roster", () => {
    const seats = [
      { identity: "npp:a", seats: 209 },
      { identity: "npp:b", seats: 210 },
      { identity: "player:c", seats: 1 },
    ];
    const annulled = tallyTerenaChamberVotes({
      voterSeats: seats,
      votes: { "npp:a": { choice: "uphold" }, "npp:b": { choice: "annul" } },
      forChoice: "annul",
      againstChoice: "uphold",
      seatsRequired: 210,
    });
    expect(annulled).toMatchObject({
      totalSeats: 420,
      seatsFor: 210,
      seatsAgainst: 209,
      seatsAbstain: 0,
      seatsNotVoting: 1,
      thresholdMet: true,
      votesCast: 2,
    });
    const ratified = tallyTerenaChamberVotes({
      voterSeats: seats,
      votes: {
        "npp:a": { choice: "ratify" },
        "player:c": { choice: "ratify" },
        "npp:b": { choice: "reject" },
      },
      forChoice: "ratify",
      againstChoice: "reject",
      seatsRequired: 210,
    });
    expect(ratified).toMatchObject({
      seatsFor: 210,
      seatsAgainst: 210,
      seatsAbstain: 0,
      seatsNotVoting: 0,
      thresholdMet: true,
      ballotsFor: 2,
      ballotsAgainst: 1,
    });
  });

  it("chooses autonomous regulation and treaty votes from party and stance", () => {
    expect(
      terenaRegulationNpcChoice({ nppParty: "5", presidentParty: "5", issuerParty: "5" })
    ).toBe("uphold");
    expect(
      terenaRegulationNpcChoice({
        nppParty: "2",
        presidentParty: "5",
        nppStance: { economic: -5, social: -4 },
        issuerStance: { economic: 3, social: 2 },
      })
    ).toBe("annul");
    expect(
      terenaRegulationNpcChoice({
        nppParty: "2",
        presidentParty: "5",
        nppStance: { economic: 3, social: 1 },
        issuerStance: { economic: 3, social: 2 },
      })
    ).toBe("uphold");
    expect(terenaRegulationNpcChoice({ nppParty: "independent" })).toBe("abstain");

    expect(terenaTreatyNpcChoice({ nppParty: "5", presidentParty: "5", category: "trade" })).toBe(
      "ratify"
    );
    expect(
      terenaTreatyNpcChoice({
        nppParty: "2",
        presidentParty: "5",
        category: "trade",
        nppStance: { economic: -5, social: -4 },
        presidentStance: { economic: 3, social: 2 },
      })
    ).toBe("reject");
    expect(
      terenaTreatyNpcChoice({
        nppParty: "2",
        presidentParty: "5",
        category: "cooperation",
        nppStance: { economic: 3, social: 1 },
        presidentStance: { economic: 3, social: 2 },
      })
    ).toBe("ratify");
    expect(
      terenaTreatyNpcChoice({ nppParty: "2", presidentParty: "5", category: "cooperation" })
    ).toBe("abstain");
  });

  it("derives treaty procedure from the operative treaty rule", () => {
    const order = emptyConstitutionalOrder();
    expect(terenaTreatyProcedure(order, 420, 10)).toEqual({
      requiresAssemblyApproval: true,
      seatsRequired: 210,
      votingStartsTurn: 10,
      votingEndsTurn: 13,
    });
    const alone = { ...order, treatyApproval: "executive_alone" as const };
    expect(terenaTreatyProcedure(alone, 420, 10)).toEqual({
      requiresAssemblyApproval: false,
      seatsRequired: 0,
      votingStartsTurn: null,
      votingEndsTurn: null,
    });
    const supermajority = { ...order, treatyApproval: "supermajority_assembly" as const };
    expect(terenaTreatyProcedure(supermajority, 420, 10)).toMatchObject({
      requiresAssemblyApproval: true,
      seatsRequired: 280,
    });
  });

  it("bounds cabinet formation, removal, vacancies and candidate selection", () => {
    const order = emptyConstitutionalOrder();
    expect(terenaCabinetFormationAllowsAppointment(order).allowed).toBe(true);
    expect(terenaCabinetRemovalNeedsConfirmation(order)).toBe(false);
    const slate = { ...order, cabinetFormation: "party_slate" as const };
    expect(terenaCabinetFormationAllowsAppointment(slate).allowed).toBe(false);
    const confidence = { ...order, cabinetFormation: "assembly_confidence" as const };
    expect(terenaCabinetRemovalNeedsConfirmation(confidence)).toBe(true);

    expect(terenaCabinetVacancyReady({ turn: 5, sinceTurn: 4 })).toBe(false);
    expect(terenaCabinetVacancyReady({ turn: 6, sinceTurn: 4 })).toBe(true);
    expect(terenaCabinetVacancyReady({ turn: 1, sinceTurn: null })).toBe(true);

    const ranked = rankTerenaNpcMinisterCandidates({
      presidentParty: "5",
      candidates: [
        {
          id: "b",
          name: "Opposition figure",
          party: "2",
          isNPP: true,
          influence: 90,
          favorability: 80,
          loyalty: 50,
          ambition: 50,
        },
        {
          id: "a",
          name: "Government figure",
          party: "5",
          isNPP: true,
          influence: 55,
          favorability: 55,
          loyalty: 60,
          ambition: 50,
        },
        {
          id: "c",
          name: "Retired figure",
          party: "5",
          isNPP: true,
          influence: 100,
          favorability: 100,
          loyalty: 100,
          ambition: 100,
          retired: true,
        },
        {
          id: "d",
          name: "Existing minister",
          party: "5",
          isNPP: true,
          influence: 100,
          favorability: 100,
          loyalty: 100,
          ambition: 100,
          currentOfficeType: "parliamentaryCabinet",
        },
      ],
    });
    expect(ranked.map((row) => row.id)).toEqual(["a", "b"]);
  });

  it("bounds NPC ministerial actions and priority designations", () => {
    expect(
      decideTerenaNpcMinisterAction({
        positionId: "minister_of_finance",
        positionName: "Minister of Finance",
        turn: 5,
        lastActionTurn: 3,
        approvalRating: 35,
        activeDirectives: 0,
      })
    ).toBeNull();
    expect(
      decideTerenaNpcMinisterAction({
        positionId: "minister_of_finance",
        positionName: "Minister of Finance",
        turn: 8,
        lastActionTurn: 1,
        approvalRating: 35,
        activeDirectives: TERENA_DIRECTIVE_MAX_ACTIVE,
      })
    ).toBeNull();
    const directive = decideTerenaNpcMinisterAction({
      positionId: "minister_of_finance",
      positionName: "Minister of Finance",
      turn: 5,
      lastActionTurn: 1,
      approvalRating: 35,
      activeDirectives: 0,
      cycle: 5,
    });
    expect(directive?.kind).toBe("directive");
    expect(directive?.title).toContain("service continuity");
    const regulation = decideTerenaNpcMinisterAction({
      positionId: "minister_of_finance",
      positionName: "Minister of Finance",
      turn: 8,
      lastActionTurn: 1,
      approvalRating: 60,
      activeDirectives: 0,
      cycle: 8,
    });
    expect(regulation?.kind).toBe("minor_regulation");
    expect(regulation?.text).toContain("existing appropriations");
    const fallbackDirective = decideTerenaNpcMinisterAction({
      positionId: "minister_of_finance",
      positionName: "Minister of Finance",
      turn: 8,
      lastActionTurn: 1,
      approvalRating: 60,
      activeDirectives: 0,
      cycle: 8,
      minorRegulationAllowed: false,
    });
    expect(fallbackDirective?.kind).toBe("directive");

    expect(
      shouldDesignateTerenaNpcPriority({ turn: 2, lastPriorityTurn: 1, usedThisYear: 0 })
    ).toBe(false);
    expect(
      shouldDesignateTerenaNpcPriority({ turn: 3, lastPriorityTurn: null, usedThisYear: 3 })
    ).toBe(false);
    expect(
      shouldDesignateTerenaNpcPriority({ turn: 3, lastPriorityTurn: null, usedThisYear: 1 })
    ).toBe(true);
  });
});
