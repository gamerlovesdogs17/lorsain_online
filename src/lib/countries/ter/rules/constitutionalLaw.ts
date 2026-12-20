/**
 * Operative constitutional law derived from the ratified constitutional order.
 *
 * Every enabled amendment alternative maps to real values here. Lifecycle and
 * gameplay hosts read these helpers instead of keeping separate copies of the
 * founding rules, so a ratified amendment changes future elections,
 * appointments, proceedings and eligibility without retroactively removing a
 * sitting officeholder.
 */
import {
  ASSEMBLY_TERM_YEARS,
  COURT_TERM_YEARS,
  PRESIDENTIAL_TERM_LIMITS,
  type ConstitutionalOrderState,
} from "./constitutionalOrder";
import {
  terenaPresidentialEligibility,
  type TerenaPresidentialFacts,
} from "./presidentialEligibility";

function includeNumber<T extends number>(values: readonly T[], value: unknown, fallback: T): T {
  return typeof value === "number" && values.includes(value as T) ? (value as T) : fallback;
}

function validVetoFraction(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0.5 && value < 1
    ? value
    : 2 / 3;
}

export function terenaAssemblyTermYears(order: ConstitutionalOrderState): number {
  return includeNumber(ASSEMBLY_TERM_YEARS, order.assemblyTermYears, 4);
}

/** 0 means no limit on elected terms. */
export function terenaPresidentialTermLimit(order: ConstitutionalOrderState): number {
  return includeNumber(PRESIDENTIAL_TERM_LIMITS, order.presidentialTermLimit, 2);
}

export function terenaVetoOverrideFraction(order: ConstitutionalOrderState): number {
  return validVetoFraction(order.vetoOverrideFraction);
}

/** Seats required in a seated chamber to override a presidential veto. */
export function terenaVetoOverrideSeats(
  totalSeats: number,
  order: ConstitutionalOrderState
): number {
  if (!Number.isSafeInteger(totalSeats) || totalSeats < 1) {
    throw new Error("Veto override requires a positive whole number of seats");
  }
  return Math.ceil(totalSeats * terenaVetoOverrideFraction(order));
}

export function terenaCourtTermYears(order: ConstitutionalOrderState): number {
  return includeNumber(COURT_TERM_YEARS, order.courtTermYears, 12);
}

function parseCivilDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("Expected a fictional ISO civil date");
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error("Invalid fictional civil date");
  }
  return date;
}

/**
 * Next regular Assembly poll under the operative term length. The anchor stays
 * at the 2026 election, so a term-length amendment changes the next qualifying
 * poll cycle without shortening or extending a sitting member's mandate.
 */
export function terenaAssemblyRegularElectionOnOrAfter(
  order: ConstitutionalOrderState,
  from: string
): string {
  const start = parseCivilDate(from);
  const interval = terenaAssemblyTermYears(order);
  const anchorYear = 2026;
  let year =
    anchorYear +
    Math.max(0, Math.ceil((start.getUTCFullYear() - anchorYear) / interval)) * interval;
  for (;;) {
    const first = new Date(Date.UTC(year, 4, 1));
    const day = 1 + ((0 - first.getUTCDay() + 7) % 7) + 7;
    const result = new Date(Date.UTC(year, 4, day));
    if (result >= start) return result.toISOString().slice(0, 10);
    year += interval;
  }
}

export function terenaAssemblyCalendarFor(order: ConstitutionalOrderState, from?: string) {
  const intervalYears = terenaAssemblyTermYears(order);
  return {
    kind: "regular_election" as const,
    officeKind: "assembly_member" as const,
    intervalYears,
    anchorYear: 2026,
    pollMonth: 5,
    nthWeekday: 2,
    weekday: "sunday" as const,
    assumptionMonthDay: "06-01",
    ...(from ? { nextPollDate: terenaAssemblyRegularElectionOnOrAfter(order, from) } : {}),
    transitionRule:
      "A ratified term length governs the next regular poll cycle. Sitting members keep their existing mandate until a lawful successor is seated.",
  };
}

export interface TerenaJudicialReviewRule {
  mode: ConstitutionalOrderState["judicialReview"];
  canStrikeLegislation: boolean;
  bindingOnPublicBodies: boolean;
  assemblyCanDisregard: boolean;
  manifestBreachOnly: boolean;
  proportionalityReview: boolean;
  revivalRequiresConstitutionalAmendment: boolean;
  standardOfReview: "strict" | "proportionality" | "manifest_breach" | "advisory";
  executiveActsReviewable: boolean;
}

export function terenaJudicialReviewRule(
  order: ConstitutionalOrderState
): TerenaJudicialReviewRule {
  switch (order.judicialReview) {
    case "strong_review":
      return {
        mode: "strong_review",
        canStrikeLegislation: true,
        bindingOnPublicBodies: true,
        assemblyCanDisregard: false,
        manifestBreachOnly: false,
        proportionalityReview: true,
        revivalRequiresConstitutionalAmendment: true,
        standardOfReview: "strict",
        executiveActsReviewable: true,
      };
    case "deferential_review":
      return {
        mode: "deferential_review",
        canStrikeLegislation: true,
        bindingOnPublicBodies: true,
        assemblyCanDisregard: false,
        manifestBreachOnly: true,
        proportionalityReview: false,
        revivalRequiresConstitutionalAmendment: true,
        standardOfReview: "manifest_breach",
        executiveActsReviewable: true,
      };
    case "legislative_finality":
      return {
        mode: "legislative_finality",
        canStrikeLegislation: false,
        bindingOnPublicBodies: false,
        assemblyCanDisregard: true,
        manifestBreachOnly: false,
        proportionalityReview: false,
        revivalRequiresConstitutionalAmendment: false,
        standardOfReview: "advisory",
        executiveActsReviewable: false,
      };
    case "standard_review":
    default:
      return {
        mode: "standard_review",
        canStrikeLegislation: true,
        bindingOnPublicBodies: true,
        assemblyCanDisregard: false,
        manifestBreachOnly: false,
        proportionalityReview: true,
        revivalRequiresConstitutionalAmendment: true,
        standardOfReview: "proportionality",
        executiveActsReviewable: true,
      };
  }
}

export function terenaExecutiveAuthorityRule(order: ConstitutionalOrderState) {
  switch (order.executiveAuthority) {
    case "standard_presidential":
      return {
        mode: order.executiveAuthority,
        majorRegulationsRequireAssemblyCoApproval: false,
        minorRegulationsAllowed: true,
        regulationsTakeImmediateEffect: true,
        councilCountersignatureRequired: false,
        assemblyRegulationAnnulmentFraction: 0.5,
        presidentMayDeclareEmergency: true,
        assemblyNoConfidenceAvailable: false,
        cabinetAdvisory: false,
        appointmentOversightBudgetOnly: true,
      };
    case "strengthened_executive":
      return {
        mode: order.executiveAuthority,
        majorRegulationsRequireAssemblyCoApproval: false,
        minorRegulationsAllowed: true,
        regulationsTakeImmediateEffect: true,
        councilCountersignatureRequired: false,
        assemblyRegulationAnnulmentFraction: 2 / 3,
        presidentMayDeclareEmergency: true,
        assemblyNoConfidenceAvailable: false,
        cabinetAdvisory: true,
        appointmentOversightBudgetOnly: false,
      };
    case "assembly_dominant":
      return {
        mode: order.executiveAuthority,
        majorRegulationsRequireAssemblyCoApproval: true,
        minorRegulationsAllowed: false,
        regulationsTakeImmediateEffect: false,
        councilCountersignatureRequired: true,
        assemblyRegulationAnnulmentFraction: 0.5,
        presidentMayDeclareEmergency: false,
        assemblyNoConfidenceAvailable: true,
        cabinetAdvisory: false,
        appointmentOversightBudgetOnly: false,
      };
    case "constrained_dual_mandate":
    default:
      return {
        mode: "constrained_dual_mandate",
        majorRegulationsRequireAssemblyCoApproval: true,
        minorRegulationsAllowed: true,
        regulationsTakeImmediateEffect: false,
        councilCountersignatureRequired: true,
        assemblyRegulationAnnulmentFraction: 0.5,
        presidentMayDeclareEmergency: true,
        assemblyNoConfidenceAvailable: false,
        cabinetAdvisory: false,
        appointmentOversightBudgetOnly: false,
      };
  }
}

export function terenaCabinetFormationRule(order: ConstitutionalOrderState) {
  switch (order.cabinetFormation) {
    case "assembly_confidence":
      return {
        mode: order.cabinetFormation,
        presidentSelectsMinisters: true,
        assemblyConfidenceRequired: true,
        pluralityPartyException: true,
        ministersRestrictedToPluralityParty: false,
        coalitionNegotiationRequired: true,
        assemblyMayRemoveWholeCabinet: true,
        presidentialDismissalNeedsConfirmation: true,
      };
    case "party_slate":
      return {
        mode: order.cabinetFormation,
        presidentSelectsMinisters: false,
        assemblyConfidenceRequired: true,
        pluralityPartyException: false,
        ministersRestrictedToPluralityParty: true,
        coalitionNegotiationRequired: true,
        assemblyMayRemoveWholeCabinet: true,
        presidentialDismissalNeedsConfirmation: true,
      };
    case "presidential_choice":
    default:
      return {
        mode: "presidential_choice",
        presidentSelectsMinisters: true,
        assemblyConfidenceRequired: false,
        pluralityPartyException: false,
        ministersRestrictedToPluralityParty: false,
        coalitionNegotiationRequired: false,
        assemblyMayRemoveWholeCabinet: false,
        presidentialDismissalNeedsConfirmation: false,
      };
  }
}

export function terenaProvincialCompetenceRule(order: ConstitutionalOrderState) {
  switch (order.provincialCompetence) {
    case "enumerated_provincial":
      return {
        mode: order.provincialCompetence,
        provincesHoldOnlyListedPowers: true,
        nationalLawSupremeInSharedAreas: true,
        provincesMayExceedNationalStandards: false,
        nationalConsentRequiredForProvincialInnovation: false,
        provincesDefaultLegislators: false,
        interprovincialNegotiationRequired: false,
        provincialFiscalAutonomy: "limited" as const,
      };
    case "national_supremacy":
      return {
        mode: order.provincialCompetence,
        provincesHoldOnlyListedPowers: false,
        nationalLawSupremeInSharedAreas: true,
        provincesMayExceedNationalStandards: false,
        nationalConsentRequiredForProvincialInnovation: true,
        provincesDefaultLegislators: false,
        interprovincialNegotiationRequired: false,
        provincialFiscalAutonomy: "directed" as const,
      };
    case "strong_devolution":
      return {
        mode: order.provincialCompetence,
        provincesHoldOnlyListedPowers: false,
        nationalLawSupremeInSharedAreas: false,
        provincesMayExceedNationalStandards: true,
        nationalConsentRequiredForProvincialInnovation: false,
        provincesDefaultLegislators: true,
        interprovincialNegotiationRequired: true,
        provincialFiscalAutonomy: "high" as const,
      };
    case "concurrent_powers":
    default:
      return {
        mode: "concurrent_powers",
        provincesHoldOnlyListedPowers: false,
        nationalLawSupremeInSharedAreas: true,
        provincesMayExceedNationalStandards: true,
        nationalConsentRequiredForProvincialInnovation: false,
        provincesDefaultLegislators: false,
        interprovincialNegotiationRequired: false,
        provincialFiscalAutonomy: "shared" as const,
      };
  }
}

export function terenaLocalGovernmentRule(order: ConstitutionalOrderState) {
  switch (order.localGovernment) {
    case "shared":
      return {
        mode: order.localGovernment,
        nationalMinimumStandards: true,
        provincesMayAddStandards: true,
        provincesMayReduceNationalPowers: false,
        nationalCanDirectMunicipalPolicy: false,
        provincialCompetenceObjectionPotential: true,
        charterCityPathway: false,
      };
    case "nationally_directed":
      return {
        mode: order.localGovernment,
        nationalMinimumStandards: true,
        provincesMayAddStandards: false,
        provincesMayReduceNationalPowers: false,
        nationalCanDirectMunicipalPolicy: true,
        provincialCompetenceObjectionPotential: false,
        charterCityPathway: false,
      };
    case "metro_charter_cities":
      return {
        mode: order.localGovernment,
        nationalMinimumStandards: true,
        provincesMayAddStandards: true,
        provincesMayReduceNationalPowers: false,
        nationalCanDirectMunicipalPolicy: false,
        provincialCompetenceObjectionPotential: true,
        charterCityPathway: true,
      };
    case "provincial_primary":
    default:
      return {
        mode: "provincial_primary",
        nationalMinimumStandards: false,
        provincesMayAddStandards: true,
        provincesMayReduceNationalPowers: true,
        nationalCanDirectMunicipalPolicy: false,
        provincialCompetenceObjectionPotential: true,
        charterCityPathway: false,
      };
  }
}

export function terenaEmergencyRule(order: ConstitutionalOrderState) {
  switch (order.emergencyPowers) {
    case "narrow_assembly_supervised":
      return {
        mode: order.emergencyPowers,
        declaredBy: "president" as const,
        confirmationRequired: true,
        confirmationDeadlineDays: 30,
        initialDurationDays: 14,
        renewalPeriodDays: 30,
        assemblyMayTerminate: true,
        courtReviewRequired: true,
        assemblyMotionCanConfirm: true,
      };
    case "broad_executive_emergency":
      return {
        mode: order.emergencyPowers,
        declaredBy: "president" as const,
        confirmationRequired: false,
        confirmationDeadlineDays: null,
        initialDurationDays: 90,
        renewalPeriodDays: null,
        assemblyMayTerminate: true,
        courtReviewRequired: false,
        assemblyMotionCanConfirm: false,
      };
    case "assembly_declared_only":
      return {
        mode: order.emergencyPowers,
        declaredBy: "assembly" as const,
        confirmationRequired: false,
        confirmationDeadlineDays: null,
        initialDurationDays: 60,
        renewalPeriodDays: 60,
        assemblyMayTerminate: true,
        courtReviewRequired: true,
        assemblyMotionCanConfirm: false,
      };
    case "standard_emergency":
    default:
      return {
        mode: "standard_emergency",
        declaredBy: "president" as const,
        confirmationRequired: true,
        confirmationDeadlineDays: 30,
        initialDurationDays: 14,
        renewalPeriodDays: 30,
        assemblyMayTerminate: true,
        courtReviewRequired: true,
        assemblyMotionCanConfirm: false,
      };
  }
}

export function terenaDefenseControlRule(order: ConstitutionalOrderState) {
  const baseline = 30;
  const unilateralDays =
    order.defenseControl === "joint_command"
      ? Math.max(7, baseline / 2)
      : order.defenseControl === "executive_command"
        ? baseline * 3
        : baseline;
  return {
    mode: order.defenseControl,
    unilateralWarWindowDays: unilateralDays,
    assemblyAuthorizationRequiredAfterWindow: true,
    assemblyReferralScheduledAutomatically: true,
    offensiveActionRequiresAssemblyAuthorization: true,
  };
}

export function terenaTreatyApprovalRule(order: ConstitutionalOrderState) {
  switch (order.treatyApproval) {
    case "assembly_and_provinces":
      return {
        mode: order.treatyApproval,
        requiresAssemblyApproval: true,
        assemblySeatFraction: 0.5,
        includesTradeTreaties: true,
        provincialConsentRequired: false,
        provincialImpactReportRequired: true,
        executiveAlone: false,
      };
    case "executive_alone":
      return {
        mode: order.treatyApproval,
        requiresAssemblyApproval: false,
        assemblySeatFraction: 0,
        includesTradeTreaties: true,
        provincialConsentRequired: false,
        provincialImpactReportRequired: false,
        executiveAlone: true,
      };
    case "supermajority_assembly":
      return {
        mode: order.treatyApproval,
        requiresAssemblyApproval: true,
        assemblySeatFraction: 2 / 3,
        includesTradeTreaties: true,
        provincialConsentRequired: false,
        provincialImpactReportRequired: false,
        executiveAlone: false,
      };
    case "assembly_ratification":
    default:
      return {
        mode: "assembly_ratification",
        requiresAssemblyApproval: true,
        assemblySeatFraction: 0.5,
        includesTradeTreaties: false,
        provincialConsentRequired: false,
        provincialImpactReportRequired: false,
        executiveAlone: false,
      };
  }
}

export function terenaCitizenshipGuardRule(order: ConstitutionalOrderState) {
  return {
    mode: order.citizenshipGuard,
    equalPoliticalRights: order.citizenshipGuard === "equal_citizenship",
    priorPublicServiceRequiredForPresident:
      order.citizenshipGuard === "duty_conditioned_citizenship",
    furtherCivicDutiesByStatute: order.citizenshipGuard === "duty_conditioned_citizenship",
  };
}

export function terenaPresidentialElectionRule(order: ConstitutionalOrderState) {
  const limit = terenaPresidentialTermLimit(order);
  return {
    mode: order.presidentialElection,
    electedTermLimit: limit,
    unlimitedTerms: limit === 0,
    countingMethod: order.presidentialElection,
  };
}

/**
 * Convenience bridge for native eligibility hosts. Pass the operative order
 * from the country state; an amendment lowering or removing the limit governs
 * future candidacies and never removes a sitting president.
 */
/** Prior public service for duty-conditioned citizenship, read from native career records. */
export function terenaHasPriorPublicService(person: {
  careerHistory?: readonly { type?: string; office?: unknown }[];
  currentOffice?: unknown;
}): boolean {
  if (person.currentOffice) return true;
  return (person.careerHistory ?? []).some(
    (event) => Boolean(event.office) && (event.type === "elected" || event.type === "appointed")
  );
}

export function terenaPresidentialEligibilityWithOrder(
  input: {
    facts?: TerenaPresidentialFacts;
    pollDate: string;
    asOfDate: string;
    electedTerms: number;
    activeDuties: readonly string[];
    priorPublicService?: boolean;
    /** Hosts that prefilter the term limit keep it out of the gap list. */
    enforceTermLimit?: boolean;
  },
  order: ConstitutionalOrderState
) {
  return terenaPresidentialEligibility({
    facts: input.facts,
    pollDate: input.pollDate,
    asOfDate: input.asOfDate,
    electedTerms: input.electedTerms,
    activeDuties: input.activeDuties,
    electedTermLimit:
      input.enforceTermLimit === false ? 0 : terenaPresidentialTermLimit(order),
    citizenshipGuard: order.citizenshipGuard,
    priorPublicService: input.priorPublicService,
  });
}

export function terenaConstitutionalRules(order: ConstitutionalOrderState) {
  const presidential = terenaPresidentialElectionRule(order);
  const vetoFraction = terenaVetoOverrideFraction(order);
  const judicialReview = terenaJudicialReviewRule(order);
  return {
    republic: {
      form: order.republicForm,
      partySystem: order.partySystem,
      pressFreedom: order.pressFreedom,
      civilLiberties: order.civilLiberties,
    },
    amendment: {
      process: order.amendmentProcess,
      entrenchment: order.entrenchment,
    },
    assembly: {
      termYears: terenaAssemblyTermYears(order),
      calendar: terenaAssemblyCalendarFor(order),
    },
    presidency: {
      ...presidential,
      termLimit: presidential.electedTermLimit,
    },
    vetoOverride: {
      fraction: vetoFraction,
      seatsFor420: terenaVetoOverrideSeats(420, order),
    },
    court: {
      termYears: terenaCourtTermYears(order),
      nonRenewable: true,
      judicialReview,
    },
    executiveAuthority: terenaExecutiveAuthorityRule(order),
    cabinetFormation: terenaCabinetFormationRule(order),
    provincialCompetence: terenaProvincialCompetenceRule(order),
    localGovernment: terenaLocalGovernmentRule(order),
    emergency: terenaEmergencyRule(order),
    defense: terenaDefenseControlRule(order),
    treaty: terenaTreatyApprovalRule(order),
    citizenship: terenaCitizenshipGuardRule(order),
    electionMethods: {
      presidential: order.presidentialElection,
      assembly: order.assemblyElection,
      partySystem: order.partySystem,
    },
  };
}

export interface TerenaConstitutionalTransitionPolicy {
  preserveSittingAssembly: true;
  preserveSittingPresident: true;
  preserveSittingJustices: true;
  preservePendingAmendmentThresholds: true;
  applyAssemblyTermTo: "next_regular_poll";
  applyPresidentialLimitTo: "future_candidacies";
  applyCourtTermTo: "new_appointments";
  applyVetoOverrideTo: "pending_and_future_override_tallies";
  notes: string[];
}

/** Transition guarantees applied when a ratified amendment changes the order. */
export function terenaConstitutionalTransitionPolicy(
  previous: ConstitutionalOrderState,
  next: ConstitutionalOrderState
): TerenaConstitutionalTransitionPolicy {
  const notes = [
    "Sitting Assembly members keep their mandate until the regular transition or a lawful vacancy process.",
    "Sitting justices keep their appointed term; a new judicial term length applies only to later appointments.",
    "A presidential term limit applies to future candidacies and does not remove a sitting president.",
    "Existing proposals keep the Assembly and provincial thresholds recorded when they were opened.",
  ];
  if (previous.assemblyTermYears !== next.assemblyTermYears) {
    notes.push(
      `The Assembly regular poll interval changes from ${terenaAssemblyTermYears(previous)} to ${terenaAssemblyTermYears(next)} years for the next qualifying poll.`
    );
  }
  if (previous.courtTermYears !== next.courtTermYears) {
    notes.push(
      `New Constitutional Court appointments serve ${terenaCourtTermYears(next)} years; current justices are unaffected.`
    );
  }
  if (previous.presidentialTermLimit !== next.presidentialTermLimit) {
    const limit = terenaPresidentialTermLimit(next);
    notes.push(
      limit === 0
        ? "Future presidential candidacies are not limited by prior elected terms."
        : `Future presidential candidacies are limited to ${limit} elected ${limit === 1 ? "term" : "terms"}.`
    );
  }
  if (previous.vetoOverrideFraction !== next.vetoOverrideFraction) {
    notes.push(
      `Presidential veto override tallies use the new ${Math.round(terenaVetoOverrideFraction(next) * 100)} percent threshold.`
    );
  }
  return {
    preserveSittingAssembly: true,
    preserveSittingPresident: true,
    preserveSittingJustices: true,
    preservePendingAmendmentThresholds: true,
    applyAssemblyTermTo: "next_regular_poll",
    applyPresidentialLimitTo: "future_candidacies",
    applyCourtTermTo: "new_appointments",
    applyVetoOverrideTo: "pending_and_future_override_tallies",
    notes,
  };
}
