import { describe, expect, it } from "vitest";
import {
  CONSTITUTION_CHANGE_SUBJECTS,
  constitutionAlternative,
  constitutionSubjectById,
} from "../data/constitutionalAmendments";
import { emptyConstitutionalOrder, type ConstitutionalOrderState } from "./constitutionalOrder";
import {
  findTerenaAmendmentAlternative,
  terenaAmendmentCatalogue,
  terenaConstitutionalOrder,
  terenaNormalizedOrderPatch,
  terenaProposeConstitutionalAmendment,
  type TerenaConstitutionalState,
  type TerenaRatifiedAmendment,
} from "./constitutionalAmendments";
import {
  terenaAssemblyCalendarFor,
  terenaAssemblyRegularElectionOnOrAfter,
  terenaAssemblyTermYears,
  terenaCabinetFormationRule,
  terenaConstitutionalRules,
  terenaConstitutionalTransitionPolicy,
  terenaCourtTermYears,
  terenaDefenseControlRule,
  terenaEmergencyRule,
  terenaExecutiveAuthorityRule,
  terenaJudicialReviewRule,
  terenaLocalGovernmentRule,
  terenaPresidentialEligibilityWithOrder,
  terenaPresidentialTermLimit,
  terenaProvincialCompetenceRule,
  terenaTreatyApprovalRule,
  terenaVetoOverrideSeats,
} from "./constitutionalLaw";
import type { TerenaPresidentialFacts } from "./presidentialEligibility";

const facts = (): TerenaPresidentialFacts => ({
  source: "explicit-fixture-attestation",
  birthDate: "1990-01-01",
  citizenship: "TER",
  residenceYearsLowerBound: 10,
  attestedAsOf: "2028-01-01",
  nationalOfficeDisqualifications: [],
});

function stateWith(subjectId: string, alternativeId: string): TerenaConstitutionalState {
  const subject = constitutionSubjectById(subjectId)!;
  const alternative = constitutionAlternative(subjectId, alternativeId)!;
  const record: TerenaRatifiedAmendment = {
    proposalId: `test-${subjectId}-${alternativeId}`,
    subjectId,
    articleId: subject.articleId,
    targetClauseId: subject.targetClauseId,
    alternativeId,
    title: `${subject.subject}: ${alternative.label}`,
    clauseText: alternative.proposedClauseText,
    priorClauseText: "Prior text",
    ratifiedTurn: 1,
    ratifiedDate: "2028-02-01",
    orderPatch: terenaNormalizedOrderPatch(alternative),
  };
  return { proposals: [], ratified: [record] };
}

describe("operative constitutional rules", () => {
  it("preserves default founding values", () => {
    const order = emptyConstitutionalOrder();
    expect(terenaAssemblyTermYears(order)).toBe(4);
    expect(terenaPresidentialTermLimit(order)).toBe(2);
    expect(terenaCourtTermYears(order)).toBe(12);
    expect(terenaVetoOverrideSeats(420, order)).toBe(280);
    expect(terenaAssemblyRegularElectionOnOrAfter(order, "2028-01-01")).toBe("2030-05-12");
    expect(terenaJudicialReviewRule(order)).toMatchObject({
      mode: "standard_review",
      bindingOnPublicBodies: true,
      proportionalityReview: true,
    });
  });

  it("changes real numbers and rules for the core institutional groups", () => {
    const single = terenaConstitutionalOrder(
      stateWith("art3_presidential_term_limit", "single_term_limit")
    );
    expect(terenaPresidentialTermLimit(single)).toBe(1);
    const unlimited = terenaConstitutionalOrder(
      stateWith("art3_presidential_term_limit", "no_term_limit")
    );
    expect(terenaPresidentialTermLimit(unlimited)).toBe(0);

    const threeYears = terenaConstitutionalOrder(
      stateWith("art4_assembly_term", "three_year_assembly")
    );
    expect(terenaAssemblyTermYears(threeYears)).toBe(3);
    expect(terenaAssemblyCalendarFor(threeYears, "2027-01-01").nextPollDate).toBe("2029-05-13");
    expect(terenaAssemblyCalendarFor(threeYears).transitionRule).toContain("Sitting members");

    const override = terenaConstitutionalOrder(
      stateWith("art5_veto_override", "three_quarters_override")
    );
    expect(terenaVetoOverrideSeats(420, override)).toBe(315);
    expect(terenaVetoOverrideSeats(100, override)).toBe(75);

    const court = terenaConstitutionalOrder(stateWith("art8_court_term", "six_year_court"));
    expect(terenaCourtTermYears(court)).toBe(6);

    const finality = terenaConstitutionalOrder(
      stateWith("art8_judicial_review", "legislative_finality")
    );
    expect(terenaJudicialReviewRule(finality)).toMatchObject({
      canStrikeLegislation: false,
      assemblyCanDisregard: true,
      standardOfReview: "advisory",
    });
    const deferential = terenaConstitutionalOrder(
      stateWith("art8_judicial_review", "deferential_review")
    );
    expect(terenaJudicialReviewRule(deferential)).toMatchObject({
      canStrikeLegislation: true,
      manifestBreachOnly: true,
      proportionalityReview: false,
    });

    const executive = terenaConstitutionalOrder(
      stateWith("art3_executive_authority", "assembly_dominant")
    );
    expect(terenaExecutiveAuthorityRule(executive)).toMatchObject({
      presidentMayDeclareEmergency: false,
      assemblyNoConfidenceAvailable: true,
    });

    const cabinet = terenaConstitutionalOrder(stateWith("art6_cabinet_formation", "party_slate"));
    expect(terenaCabinetFormationRule(cabinet)).toMatchObject({
      ministersRestrictedToPluralityParty: true,
      assemblyConfidenceRequired: true,
    });
  });

  it("keeps constitutional-review and emergency rules distinct across alternatives", () => {
    const strong = terenaJudicialReviewRule(
      terenaConstitutionalOrder(stateWith("art8_judicial_review", "strong_review"))
    );
    expect(strong.standardOfReview).toBe("strict");
    expect(strong.executiveActsReviewable).toBe(true);

    const broad = terenaConstitutionalOrder(
      stateWith("art10_emergency_powers", "broad_executive_emergency")
    );
    expect(terenaEmergencyRule(broad)).toMatchObject({
      declaredBy: "president",
      confirmationRequired: false,
      initialDurationDays: 90,
      courtReviewRequired: false,
    });
    const assemblyOnly = terenaConstitutionalOrder(
      stateWith("art10_emergency_powers", "assembly_declared_only")
    );
    expect(terenaEmergencyRule(assemblyOnly)).toMatchObject({
      declaredBy: "assembly",
      initialDurationDays: 60,
      renewalPeriodDays: 60,
    });

    const joint = terenaConstitutionalOrder(stateWith("art10_defense_control", "joint_command"));
    expect(terenaDefenseControlRule(joint).unilateralWarWindowDays).toBe(15);
    const executiveCommand = terenaConstitutionalOrder(
      stateWith("art10_defense_control", "executive_command")
    );
    expect(terenaDefenseControlRule(executiveCommand).unilateralWarWindowDays).toBe(90);

    const treaty = terenaConstitutionalOrder(
      stateWith("art11_treaty_approval", "supermajority_assembly")
    );
    expect(terenaTreatyApprovalRule(treaty)).toMatchObject({
      requiresAssemblyApproval: true,
      assemblySeatFraction: 2 / 3,
    });
    const executiveAlone = terenaConstitutionalOrder(
      stateWith("art11_treaty_approval", "executive_alone")
    );
    expect(terenaTreatyApprovalRule(executiveAlone).requiresAssemblyApproval).toBe(false);
  });

  it("distinguishes provincial competence and local government modes", () => {
    const devolved = terenaConstitutionalOrder(
      stateWith("art9_provincial_competence", "strong_devolution")
    );
    expect(terenaProvincialCompetenceRule(devolved)).toMatchObject({
      provincesDefaultLegislators: true,
      nationalLawSupremeInSharedAreas: false,
      provincialFiscalAutonomy: "high",
    });
    const supremacy = terenaConstitutionalOrder(
      stateWith("art9_provincial_competence", "national_supremacy")
    );
    expect(supremacy.localGovernment).toBe("nationally_directed");
    expect(terenaLocalGovernmentRule(supremacy).nationalCanDirectMunicipalPolicy).toBe(true);

    const charter = terenaConstitutionalOrder(
      stateWith("art9_local_government", "metro_charter_cities")
    );
    expect(terenaLocalGovernmentRule(charter)).toMatchObject({
      charterCityPathway: true,
      nationalMinimumStandards: true,
    });
    expect(charter.localGovernment).not.toBe(
      terenaConstitutionalOrder(stateWith("art9_local_government", "shared_local_gov"))
        .localGovernment
    );
  });

  it("applies presidential term limits and civic duty rules to future candidacies", () => {
    const base = {
      facts: facts(),
      pollDate: "2028-10-14",
      asOfDate: "2028-08-01",
      electedTerms: 1,
      activeDuties: [],
    };
    const single = { ...emptyConstitutionalOrder(), presidentialTermLimit: 1 as const };
    expect(terenaPresidentialEligibilityWithOrder(base, single).eligible).toBe(false);
    expect(
      terenaPresidentialEligibilityWithOrder({ ...base, electedTerms: 0 }, single).eligible
    ).toBe(true);

    const three = { ...emptyConstitutionalOrder(), presidentialTermLimit: 3 as const };
    expect(
      terenaPresidentialEligibilityWithOrder({ ...base, electedTerms: 2 }, three).eligible
    ).toBe(true);
    expect(
      terenaPresidentialEligibilityWithOrder({ ...base, electedTerms: 3 }, three).eligible
    ).toBe(false);

    const unlimited = { ...emptyConstitutionalOrder(), presidentialTermLimit: 0 as const };
    expect(
      terenaPresidentialEligibilityWithOrder({ ...base, electedTerms: 12 }, unlimited).eligible
    ).toBe(true);

    const duty = {
      ...emptyConstitutionalOrder(),
      citizenshipGuard: "duty_conditioned_citizenship" as const,
    };
    expect(terenaPresidentialEligibilityWithOrder(base, duty).eligible).toBe(false);
    expect(
      terenaPresidentialEligibilityWithOrder({ ...base, priorPublicService: true }, duty).eligible
    ).toBe(true);
  });

  it("applies an Assembly term change only to the next qualifying poll cycle", () => {
    const baseline = emptyConstitutionalOrder();
    const fiveYear = { ...emptyConstitutionalOrder(), assemblyTermYears: 5 as const };
    expect(terenaAssemblyCalendarFor(baseline, "2028-01-01").nextPollDate).toBe("2030-05-12");
    expect(terenaAssemblyCalendarFor(fiveYear, "2028-01-01").nextPollDate).toBe("2031-05-11");
    const policy = terenaConstitutionalTransitionPolicy(baseline, fiveYear);
    expect(policy).toMatchObject({
      preserveSittingAssembly: true,
      preserveSittingPresident: true,
      preserveSittingJustices: true,
      applyAssemblyTermTo: "next_regular_poll",
      applyCourtTermTo: "new_appointments",
    });
    expect(policy.notes.join(" ")).toContain("changes from 4 to 5 years");
  });

  it("normalizes legacy ratified rule patches without rewriting history", () => {
    const legacy: TerenaConstitutionalState = {
      proposals: [],
      ratified: [
        {
          proposalId: "legacy-000001",
          subjectId: "art4_assembly_term",
          articleId: "ARTICLE_IV",
          targetClauseId: "ART_IV_S1_C2",
          alternativeId: "five_year_assembly",
          title: "Assembly term length: Five-year legislative cycle",
          clauseText: "Five years.",
          priorClauseText: "Four years.",
          ratifiedTurn: 5,
          ratifiedDate: "2028-04-01",
          orderPatch: {},
        },
      ],
    };
    const order = terenaConstitutionalOrder(legacy);
    expect(order.assemblyTermYears).toBe(5);
    expect(legacy.ratified[0]?.orderPatch).toEqual({});
  });
});

describe("catalogue enforcement gates", () => {
  it("gives every selectable alternative a change in operative rules", () => {
    const baseline = JSON.stringify(terenaConstitutionalRules(emptyConstitutionalOrder()));
    const selectable = terenaAmendmentCatalogue().flatMap((subject) =>
      subject.alternatives
        .filter((alternative) => alternative.selectable)
        .map((alternative) => ({ subject, alternative }))
    );
    expect(selectable.length).toBe(26);
    for (const { subject, alternative } of selectable) {
      expect(alternative.mechanicalEffects.length).toBeGreaterThan(0);
      const order = terenaConstitutionalOrder(stateWith(subject.id, alternative.id));
      expect(
        JSON.stringify(terenaConstitutionalRules(order)),
        `${subject.id}:${alternative.id}`
      ).not.toBe(baseline);
    }
  });

  it("opens Article II civil society and press alternatives with operative enforcement", () => {
    for (const [subjectId, alternativeId] of [
      ["art2_civil_liberties", "broad_democratic_liberties"],
      ["art2_civil_liberties", "security_qualified_liberties"],
      ["art2_civil_liberties", "restricted_political_expression"],
      ["art2_press_freedom", "licensed_press"],
      ["art2_press_freedom", "state_media_priority"],
    ] as const) {
      const found = findTerenaAmendmentAlternative(subjectId, alternativeId);
      expect(found?.selectable, `${subjectId}:${alternativeId}`).toBe(true);
      expect(
        found?.enforcement === "fully_operative" || found?.enforcement === "partially_operative"
      ).toBe(true);
      expect(found?.enforcementNote).toBeTruthy();
      expect(
        terenaProposeConstitutionalAmendment(emptyTerenaConstitutionalStateForTest(), {
          proposalId: "proposal-000001",
          sponsorKey: "character:one",
          subjectId,
          alternativeId,
          turn: 1,
        }).ok
      ).toBe(true);
    }
  });

  it("keeps unsupported election, party and referendum options unavailable", () => {
    for (const [subjectId, alternativeId] of [
      ["art3_presidential_election_mode", "plurality"],
      ["art4_assembly_election_mode", "fptp"],
      ["art7_party_system", "single_legal_party"],
      ["art12_amendment_process", "simple_plus_referendum"],
      ["art12_unamendable_core", "soft_entrenchment"],
      ["art1_republic_form", "unitary_party_republic"],
    ] as const) {
      const found = findTerenaAmendmentAlternative(subjectId, alternativeId);
      expect(found?.selectable, `${subjectId}:${alternativeId}`).toBe(false);
      expect(found?.unavailableReason).toBeTruthy();
      expect(
        terenaProposeConstitutionalAmendment(emptyTerenaConstitutionalStateForTest(), {
          proposalId: "proposal-000001",
          sponsorKey: "character:one",
          subjectId,
          alternativeId,
          turn: 1,
        }).ok
      ).toBe(false);
    }
    expect(CONSTITUTION_CHANGE_SUBJECTS).toHaveLength(21);
  });

  it("stores the operative term limit patch when a proposal opens", () => {
    const proposed = terenaProposeConstitutionalAmendment(emptyTerenaConstitutionalStateForTest(), {
      proposalId: "proposal-000001",
      sponsorKey: "character:one",
      subjectId: "art3_presidential_term_limit",
      alternativeId: "single_term_limit",
      turn: 1,
    });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    expect(proposed.proposal.orderPatch.presidentialTermLimit).toBe(1);
    expect(proposed.proposal.orderPatch.presidentialTermLimit).not.toBeUndefined();
  });
});

function emptyTerenaConstitutionalStateForTest(): TerenaConstitutionalState {
  return { proposals: [], ratified: [] };
}

// Type check that every mode is assignable to the operative order.
const _checkOrder: ConstitutionalOrderState = emptyConstitutionalOrder();
void _checkOrder;
