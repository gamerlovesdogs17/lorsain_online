import geography from "../data/terena_geography.json";
import constitution from "../data/terena_constitution.json";
import {
  CONSTITUTION_CHANGE_SUBJECTS,
  constitutionAlternative,
  constitutionSubjectById,
  type ConstitutionChangeAlternative,
  type ConstitutionChangeSubject,
} from "../data/constitutionalAmendments";
import {
  amendmentThresholds,
  emptyConstitutionalOrder,
  isEntrenchedArticle,
  type ConstitutionalOrderState,
} from "./constitutionalOrder";

export const TERENA_ASSEMBLY_AUTHORIZED_SEATS = 420;
export const TERENA_PROVINCE_IDS = geography.provinces.map((row) => row.id) as readonly string[];

const KNOWN_ORDER_KEYS = new Set([
  "partySystem",
  "presidentialElection",
  "assemblyElection",
  "assemblyTermYears",
  "presidentialTermLimit",
  "vetoOverrideFraction",
  "courtTermYears",
  "judicialReview",
  "provincialCompetence",
  "emergencyPowers",
  "treatyApproval",
  "amendmentProcess",
  "civilLiberties",
  "executiveAuthority",
  "republicForm",
  "citizenshipGuard",
  "cabinetFormation",
  "pressFreedom",
  "localGovernment",
  "defenseControl",
  "entrenchment",
]);

const SUPPORTED_RULE_PATCH_KEYS = new Set([
  "presidential_term_limit",
  "assembly_term_years",
  "veto_override_fraction",
  "court_term_years",
]);

const SUPPORTED_RULE_VALUES: Record<string, readonly number[]> = {
  presidential_term_limit: [0, 1, 2, 3],
  assembly_term_years: [3, 4, 5, 6],
  veto_override_fraction: [0.55, 0.6, 2 / 3, 0.75],
  court_term_years: [6, 9, 12, 15],
};

/** Values whose separate native institution is not implemented yet stay unavailable. */
const UNSUPPORTED_ORDER_VALUES: Partial<
  Record<keyof ConstitutionalOrderState, { values: readonly string[]; reason: string }>
> = {
  amendmentProcess: {
    values: ["assembly_simple_plus_referendum"],
    reason: "National referendum is not implemented yet.",
  },
  entrenchment: {
    values: ["election_interlock", "referendum_core"],
    reason: "Election interlock and core referendum are not implemented yet.",
  },
  presidentialElection: {
    values: ["plurality", "majority_runoff", "assembly_selection"],
    reason:
      "Native presidential counts use ranked-choice voting; this counting method is not implemented.",
  },
  assemblyElection: {
    values: ["closed_list_pr", "mixed_member", "fptp"],
    reason: "Native Assembly elections use STV; this electoral system is not implemented.",
  },
  partySystem: {
    values: ["restricted_registration", "single_legal_party", "nonpartisan_candidates"],
    reason:
      "Party registration and ballot-status restrictions are not wired into native party and election administration.",
  },
  republicForm: {
    values: ["peoples_republic", "unitary_party_republic"],
    reason:
      "Form-of-republic alternatives have no separate native enforcement; use the specific executive, judicial, party-system or election amendments instead.",
  },
  executiveAuthority: {
    values: [
      "constrained_dual_mandate",
      "standard_presidential",
      "strengthened_executive",
      "assembly_dominant",
    ],
    reason:
      "Executive regulation co-approval, council countersignature and Assembly no-confidence procedures are not implemented yet.",
  },
  cabinetFormation: {
    values: ["presidential_choice", "assembly_confidence", "party_slate"],
    reason:
      "Assembly confidence votes and party-slate cabinet formation are not implemented yet; the President appoints ministers directly.",
  },
  localGovernment: {
    values: ["provincial_primary", "shared", "nationally_directed", "metro_charter_cities"],
    reason: "Municipal institutions and charter-city procedures are not implemented yet.",
  },
  emergencyPowers: {
    values: [
      "narrow_assembly_supervised",
      "standard_emergency",
      "broad_executive_emergency",
      "assembly_declared_only",
    ],
    reason:
      "A national emergency declaration with Assembly confirmation, renewal and termination is not implemented yet.",
  },
  defenseControl: {
    values: ["civil_supremacy", "joint_command", "executive_command"],
    reason:
      "Assembly authorisation of military deployments and the unilateral command window are not implemented yet.",
  },
  treatyApproval: {
    values: [
      "assembly_ratification",
      "assembly_and_provinces",
      "executive_alone",
      "supermajority_assembly",
    ],
    reason: "A native treaty negotiation and ratification workflow is not implemented yet.",
  },
};

/** Operable but not yet complete: native hooks exist for some institutional actions only. */
const PARTIAL_ORDER_VALUES: Partial<
  Record<keyof ConstitutionalOrderState, { values: readonly string[]; note: string }>
> = {
  provincialCompetence: {
    values: [
      "enumerated_provincial",
      "concurrent_powers",
      "national_supremacy",
      "strong_devolution",
    ],
    note: "Enforced on provincial-motion admissibility and adopted priorities; fiscal autonomy and national consent procedures are not yet modelled.",
  },
};

/** Article II alternatives wired into the Stage 6 civil society, media and court hosts. */
const CIVIL_SOCIETY_ENFORCEMENT: Record<
  string,
  {
    selectable: true;
    enforcement: "fully_operative" | "partially_operative";
    enforcementNote: string;
  }
> = {
  "art2_civil_liberties/broad_democratic_liberties": {
    selectable: true,
    enforcement: "fully_operative",
    enforcementNote:
      "Enforced on organization registration, assembly permits, organizing capacity and court-ordered restrictions. Freedom of conscience and religion are not separately modelled.",
  },
  "art2_civil_liberties/security_qualified_liberties": {
    selectable: true,
    enforcement: "partially_operative",
    enforcementNote:
      "Enforced through registration, protest permits, government restrictions and court review under the operative judicial review mode. Assembly legislation by simple majority is represented by the permit and restriction gates.",
  },
  "art2_civil_liberties/restricted_political_expression": {
    selectable: true,
    enforcement: "partially_operative",
    enforcementNote:
      "Enforced through registration, campaign and protest permits, suspension of critical organizations without court review and press licensing. Party banning is not modelled.",
  },
  "art2_press_freedom/licensed_press": {
    selectable: true,
    enforcement: "partially_operative",
    enforcementNote:
      "Enforced through outlet licence status derived from the governing economic lean, editorial blocking and reduced reach. A separate licensing authority procedure is not modelled.",
  },
  "art2_press_freedom/state_media_priority": {
    selectable: true,
    enforcement: "fully_operative",
    enforcementNote:
      "Enforced by raising public broadcaster reach and prioritising government-aligned outlets in the media desk and opinion snapshot.",
  },
};

/** Translate legacy numeric rule patches into operative constitutional order fields. */
export function terenaNormalizedOrderPatch(
  alternative: ConstitutionChangeAlternative
): Partial<ConstitutionalOrderState> {
  const patch: Partial<ConstitutionalOrderState> = { ...(alternative.orderPatch ?? {}) };
  const rules = alternative.rulePatch ?? {};
  if (rules.presidential_term_limit !== undefined)
    patch.presidentialTermLimit =
      rules.presidential_term_limit as ConstitutionalOrderState["presidentialTermLimit"];
  if (rules.assembly_term_years !== undefined)
    patch.assemblyTermYears =
      rules.assembly_term_years as ConstitutionalOrderState["assemblyTermYears"];
  if (rules.veto_override_fraction !== undefined)
    patch.vetoOverrideFraction = rules.veto_override_fraction;
  if (rules.court_term_years !== undefined)
    patch.courtTermYears = rules.court_term_years as ConstitutionalOrderState["courtTermYears"];
  return patch;
}

export type TerenaEnforcementStatus =
  "founding_baseline" | "fully_operative" | "partially_operative" | "unavailable";

export type TerenaAmendmentAlternativeView = ConstitutionChangeAlternative & {
  isFounding: boolean;
  selectable: boolean;
  enforcement: TerenaEnforcementStatus;
  enforcementNote?: string;
  unavailableReason?: string;
};

export type TerenaAmendmentSubjectView = Omit<ConstitutionChangeSubject, "alternatives"> & {
  alternatives: TerenaAmendmentAlternativeView[];
};

function alternativeAvailability(
  subject: ConstitutionChangeSubject,
  alternative: ConstitutionChangeAlternative
): {
  selectable: boolean;
  enforcement: TerenaEnforcementStatus;
  enforcementNote?: string;
  unavailableReason?: string;
} {
  if (alternative.id === subject.foundingAlternativeId) {
    return {
      selectable: false,
      enforcement: "founding_baseline",
      unavailableReason: "Founding text is the current baseline.",
    };
  }
  const civilSocietyOverride = CIVIL_SOCIETY_ENFORCEMENT[`${subject.id}/${alternative.id}`];
  if (civilSocietyOverride) return civilSocietyOverride;
  const rules = alternative.rulePatch ?? {};
  for (const [key, value] of Object.entries(rules)) {
    if (!SUPPORTED_RULE_PATCH_KEYS.has(key)) {
      return {
        selectable: false,
        enforcement: "unavailable",
        unavailableReason: "No operative institution is wired yet.",
      };
    }
    if (!SUPPORTED_RULE_VALUES[key]?.includes(value)) {
      return {
        selectable: false,
        enforcement: "unavailable",
        unavailableReason: "This value has no operative constitutional rule yet.",
      };
    }
  }
  const patch = terenaNormalizedOrderPatch(alternative);
  const keys = Object.keys(patch);
  if (keys.length === 0) {
    return {
      selectable: false,
      enforcement: "unavailable",
      unavailableReason: "No operative institution is wired yet.",
    };
  }
  let partialNote: string | undefined;
  for (const key of keys) {
    if (!KNOWN_ORDER_KEYS.has(key)) {
      return {
        selectable: false,
        enforcement: "unavailable",
        unavailableReason: "No operative institution is wired yet.",
      };
    }
    const value = patch[key as keyof ConstitutionalOrderState];
    const blocked = UNSUPPORTED_ORDER_VALUES[key as keyof ConstitutionalOrderState];
    if (blocked && typeof value === "string" && blocked.values.includes(value)) {
      return {
        selectable: false,
        enforcement: "unavailable",
        unavailableReason: blocked.reason,
      };
    }
    const partial = PARTIAL_ORDER_VALUES[key as keyof ConstitutionalOrderState];
    if (partial && typeof value === "string" && partial.values.includes(value)) {
      partialNote = partial.note;
    }
  }
  return partialNote
    ? {
        selectable: true,
        enforcement: "partially_operative",
        enforcementNote: partialNote,
      }
    : { selectable: true, enforcement: "fully_operative" };
}

/** Full 21-subject catalogue. Unsupported alternatives stay visible but cannot be proposed. */
export function terenaAmendmentCatalogue(): readonly TerenaAmendmentSubjectView[] {
  return CONSTITUTION_CHANGE_SUBJECTS.map((subject) => ({
    ...subject,
    alternatives: subject.alternatives.map((alternative) => {
      const availability = alternativeAvailability(subject, alternative);
      return {
        ...alternative,
        orderPatch: terenaNormalizedOrderPatch(alternative),
        isFounding: alternative.id === subject.foundingAlternativeId,
        ...availability,
      };
    }),
  }));
}

export function findTerenaAmendmentAlternative(subjectId: string, alternativeId: string) {
  const subject = constitutionSubjectById(subjectId);
  const alternative = constitutionAlternative(subjectId, alternativeId);
  if (!subject || !alternative) return null;
  const availability = alternativeAvailability(subject, alternative);
  return { subject, alternative, ...availability };
}

export interface TerenaConstitutionalProposal {
  id: string;
  subjectId: string;
  articleId: string;
  targetClauseId: string;
  alternativeId: string;
  title: string;
  clauseText: string;
  priorClauseText: string;
  sponsorKey: string;
  status: "assembly_voting" | "pending_provincial" | "ratified" | "failed";
  assemblySeatsRequired: number;
  assemblyClosesTurn: number;
  assemblyBallots: Record<
    string,
    { vote: "for" | "against" | "abstain"; seats: number; castTurn: number }
  >;
  assemblyForSeats: number;
  assemblyAgainstSeats: number;
  provincesRequired: number;
  provincialYes: string[];
  provincialNo: string[];
  provincialBallots?: Record<
    string,
    {
      provinceId: string;
      organizationId: string;
      identity: string;
      partyId: string;
      weight: number;
      vote: "for" | "against" | "abstain";
      castTurn: number;
    }
  >;
  orderPatch: Partial<ConstitutionalOrderState>;
  createdTurn: number;
  ratifiedTurn?: number;
}

export interface TerenaRatifiedAmendment {
  proposalId: string;
  subjectId: string;
  articleId: string;
  targetClauseId: string;
  alternativeId: string;
  title: string;
  clauseText: string;
  priorClauseText: string;
  ratifiedTurn: number;
  ratifiedDate: string;
  orderPatch: Partial<ConstitutionalOrderState>;
}

export interface TerenaConstitutionalState {
  proposals: TerenaConstitutionalProposal[];
  ratified: TerenaRatifiedAmendment[];
}

export function emptyTerenaConstitutionalState(): TerenaConstitutionalState {
  return { proposals: [], ratified: [] };
}

export function terenaConstitutionalOrder(
  state: TerenaConstitutionalState
): ConstitutionalOrderState {
  const order = emptyConstitutionalOrder();
  for (const record of state.ratified) {
    const alternative = constitutionAlternative(record.subjectId, record.alternativeId);
    // Legacy records stored rule patches separately. Normalize them on read so
    // existing worlds gain the operative values without rewriting history.
    Object.assign(
      order,
      alternative ? terenaNormalizedOrderPatch(alternative) : {},
      record.orderPatch
    );
    order.clauseTexts[record.targetClauseId] = record.clauseText;
    order.lastAmendedDate = record.ratifiedDate;
  }
  return order;
}

export function terenaAmendmentThresholds(order: ConstitutionalOrderState, articleId: string) {
  const core = isEntrenchedArticle(articleId);
  const base = amendmentThresholds(order, core);
  return {
    assemblySeatsRequired: Math.ceil(base.assemblyFraction * TERENA_ASSEMBLY_AUTHORIZED_SEATS),
    provincesRequired: base.provincesRequired,
    referendumRequired: base.referendumRequired,
    blockedByHardCore: core && order.entrenchment === "hard_core",
  };
}

export function terenaCurrentClauseText(
  order: ConstitutionalOrderState,
  clauseId: string
): string | null {
  if (order.clauseTexts[clauseId]) return order.clauseTexts[clauseId];
  const fileClause = constitution.document.articles
    .flatMap((article) => article.sections)
    .flatMap((section) => section.clauses)
    .find((clause) => clause.id === clauseId);
  return fileClause?.text ?? null;
}

export function terenaProposeConstitutionalAmendment(
  state: TerenaConstitutionalState,
  input: {
    proposalId: string;
    sponsorKey: string;
    subjectId: string;
    alternativeId: string;
    turn: number;
  }
):
  | { ok: true; proposal: TerenaConstitutionalProposal; state: TerenaConstitutionalState }
  | { ok: false; error: string } {
  if (state.proposals.some((row) => row.id === input.proposalId)) {
    return { ok: false, error: "Use a fresh proposal id" };
  }
  const found = findTerenaAmendmentAlternative(input.subjectId, input.alternativeId);
  if (!found) return { ok: false, error: "Unknown amendment subject or alternative" };
  if (found.alternative.id === found.subject.foundingAlternativeId) {
    return { ok: false, error: "Cannot propose the founding alternative as an amendment" };
  }
  if (!found.selectable) {
    return { ok: false, error: found.unavailableReason ?? "Alternative is not enforced" };
  }
  if (
    state.proposals.some(
      (row) =>
        row.subjectId === input.subjectId &&
        (row.status === "assembly_voting" || row.status === "pending_provincial")
    )
  ) {
    return { ok: false, error: "An amendment for this subject is already pending" };
  }
  const order = terenaConstitutionalOrder(state);
  const thresholds = terenaAmendmentThresholds(order, found.subject.articleId);
  if (thresholds.blockedByHardCore) {
    return { ok: false, error: "The entrenchment clause forbids amending this article" };
  }
  if (thresholds.referendumRequired) {
    return { ok: false, error: "National referendum is not implemented yet" };
  }
  const priorClauseText = terenaCurrentClauseText(order, found.subject.targetClauseId);
  if (priorClauseText === null)
    return { ok: false, error: "Target clause is not in the Constitution" };
  const proposal: TerenaConstitutionalProposal = {
    id: input.proposalId,
    subjectId: found.subject.id,
    articleId: found.subject.articleId,
    targetClauseId: found.subject.targetClauseId,
    alternativeId: found.alternative.id,
    title: `${found.subject.subject}: ${found.alternative.label}`,
    clauseText: found.alternative.proposedClauseText,
    priorClauseText,
    sponsorKey: input.sponsorKey,
    status: "assembly_voting",
    assemblySeatsRequired: thresholds.assemblySeatsRequired,
    assemblyClosesTurn: input.turn + 1,
    assemblyBallots: {},
    assemblyForSeats: 0,
    assemblyAgainstSeats: 0,
    provincesRequired: thresholds.provincesRequired,
    provincialYes: [],
    provincialNo: [],
    provincialBallots: {},
    orderPatch: terenaNormalizedOrderPatch(found.alternative),
    createdTurn: input.turn,
  };
  return { ok: true, proposal, state: { ...state, proposals: [...state.proposals, proposal] } };
}

export function terenaCastAssemblyAmendmentBallot(
  state: TerenaConstitutionalState,
  input: {
    proposalId: string;
    voterKey: string;
    vote: "for" | "against" | "abstain";
    seats: number;
    turn: number;
  }
):
  | { ok: true; proposal: TerenaConstitutionalProposal; state: TerenaConstitutionalState }
  | { ok: false; error: string } {
  if (!Number.isSafeInteger(input.seats) || input.seats < 1) {
    return { ok: false, error: "Invalid seated ballot weight" };
  }
  const index = state.proposals.findIndex((row) => row.id === input.proposalId);
  if (index < 0) return { ok: false, error: "Proposal not found" };
  const current = state.proposals[index]!;
  if (current.status !== "assembly_voting") {
    return { ok: false, error: "Proposal is not accepting Assembly ballots" };
  }
  if (input.turn > current.assemblyClosesTurn) {
    return { ok: false, error: "Assembly ballot window has closed" };
  }
  const next: TerenaConstitutionalProposal = {
    ...current,
    assemblyBallots: {
      ...current.assemblyBallots,
      [input.voterKey]: { vote: input.vote, seats: input.seats, castTurn: input.turn },
    },
  };
  return {
    ok: true,
    proposal: next,
    state: { ...state, proposals: state.proposals.map((row, i) => (i === index ? next : row)) },
  };
}

export function terenaAssemblyBallotTally(proposal: TerenaConstitutionalProposal) {
  let forSeats = 0;
  let againstSeats = 0;
  for (const ballot of Object.values(proposal.assemblyBallots)) {
    if (ballot.vote === "for") forSeats += ballot.seats;
    else if (ballot.vote === "against") againstSeats += ballot.seats;
  }
  return { forSeats, againstSeats };
}

/** Finalize the separate Assembly supermajority ballot. No presidential signature or veto exists. */
export function terenaApplyAssemblyAmendmentBallot(
  state: TerenaConstitutionalState,
  input: { proposalId: string; forSeats: number; againstSeats: number; turn: number; date: string }
):
  | { ok: true; proposal: TerenaConstitutionalProposal; state: TerenaConstitutionalState }
  | { ok: false; error: string } {
  if (
    !Number.isSafeInteger(input.forSeats) ||
    !Number.isSafeInteger(input.againstSeats) ||
    input.forSeats < 0 ||
    input.againstSeats < 0 ||
    input.forSeats + input.againstSeats > TERENA_ASSEMBLY_AUTHORIZED_SEATS
  ) {
    return { ok: false, error: "Invalid Assembly seat total" };
  }
  const index = state.proposals.findIndex((row) => row.id === input.proposalId);
  if (index < 0) return { ok: false, error: "Proposal not found" };
  const current = state.proposals[index]!;
  if (current.status !== "assembly_voting") {
    return { ok: false, error: "Proposal is not awaiting an Assembly ballot" };
  }
  if (input.forSeats < current.assemblySeatsRequired) {
    const failed = { ...current, status: "failed" as const };
    return {
      ok: true,
      proposal: failed,
      state: {
        ...state,
        proposals: state.proposals.map((row, i) => (i === index ? failed : row)),
      },
    };
  }
  if (current.provincesRequired > 0) {
    const pending = {
      ...current,
      status: "pending_provincial" as const,
      assemblyForSeats: input.forSeats,
      assemblyAgainstSeats: input.againstSeats,
    };
    return {
      ok: true,
      proposal: pending,
      state: {
        ...state,
        proposals: state.proposals.map((row, i) => (i === index ? pending : row)),
      },
    };
  }
  return terenaRatifyConstitutionalAmendment(state, {
    proposalId: current.id,
    turn: input.turn,
    date: input.date,
  });
}

export function terenaApplyProvincialAssemblyOutcome(
  state: TerenaConstitutionalState,
  input: {
    proposalId: string;
    provinceId: string;
    approve: boolean;
    ballots: readonly {
      provinceId: string;
      organizationId: string;
      identity: string;
      partyId: string;
      weight: number;
      vote: "for" | "against" | "abstain";
      castTurn: number;
    }[];
    turn: number;
    date: string;
  }
) {
  const index = state.proposals.findIndex((row) => row.id === input.proposalId);
  if (index < 0) return { ok: false as const, error: "Proposal not found" };
  const current = state.proposals[index]!;
  if (current.status !== "pending_provincial")
    return { ok: false as const, error: "Proposal is not awaiting provincial ratification" };
  if (input.ballots.some((row) => row.provinceId !== input.provinceId))
    return { ok: false as const, error: "Provincial ballot belongs to another assembly" };
  const provincialBallots = { ...(current.provincialBallots ?? {}) };
  for (const ballot of input.ballots) {
    const key = `${ballot.provinceId}:${ballot.organizationId}:${ballot.identity}`;
    if (provincialBallots[key]) {
      if (JSON.stringify(provincialBallots[key]) !== JSON.stringify(ballot))
        return { ok: false as const, error: "Provincial ballot already has a different record" };
      continue;
    }
    provincialBallots[key] = { ...ballot };
  }
  const updated: TerenaConstitutionalProposal = {
    ...current,
    provincialBallots,
  };
  const nextState: TerenaConstitutionalState = {
    ...state,
    proposals: state.proposals.map((row, i) => (i === index ? updated : row)),
  };
  return terenaApplyProvincialRatification(nextState, {
    proposalId: input.proposalId,
    provinceId: input.provinceId,
    approve: input.approve,
    turn: input.turn,
    date: input.date,
  });
}

export function terenaApplyProvincialRatification(
  state: TerenaConstitutionalState,
  input: { proposalId: string; provinceId: string; approve: boolean; turn: number; date: string }
):
  | {
      ok: true;
      proposal: TerenaConstitutionalProposal;
      state: TerenaConstitutionalState;
      ratified: boolean;
    }
  | { ok: false; error: string } {
  if (!TERENA_PROVINCE_IDS.includes(input.provinceId)) {
    return { ok: false, error: "Unknown province" };
  }
  const index = state.proposals.findIndex((row) => row.id === input.proposalId);
  if (index < 0) return { ok: false, error: "Proposal not found" };
  const current = state.proposals[index]!;
  if (current.status !== "pending_provincial") {
    return { ok: false, error: "Proposal is not awaiting provincial ratification" };
  }
  if (current.provincesRequired < 1) {
    return { ok: false, error: "Proposal does not require provincial ratification" };
  }
  const yes = new Set(current.provincialYes.filter((id) => id !== input.provinceId));
  const no = new Set(current.provincialNo.filter((id) => id !== input.provinceId));
  if (input.approve) yes.add(input.provinceId);
  else no.add(input.provinceId);
  const updated: TerenaConstitutionalProposal = {
    ...current,
    provincialYes: TERENA_PROVINCE_IDS.filter((id) => yes.has(id)),
    provincialNo: TERENA_PROVINCE_IDS.filter((id) => no.has(id)),
  };
  if (yes.size >= current.provincesRequired) {
    return terenaRatifyConstitutionalAmendment(
      { ...state, proposals: state.proposals.map((row, i) => (i === index ? updated : row)) },
      { proposalId: updated.id, turn: input.turn, date: input.date }
    );
  }
  if (no.size > TERENA_PROVINCE_IDS.length - current.provincesRequired) {
    const failed = { ...updated, status: "failed" as const };
    return {
      ok: true,
      proposal: failed,
      ratified: false,
      state: {
        ...state,
        proposals: state.proposals.map((row, i) => (i === index ? failed : row)),
      },
    };
  }
  return {
    ok: true,
    proposal: updated,
    ratified: false,
    state: {
      ...state,
      proposals: state.proposals.map((row, i) => (i === index ? updated : row)),
    },
  };
}

function terenaRatifyConstitutionalAmendment(
  state: TerenaConstitutionalState,
  input: { proposalId: string; turn: number; date: string }
):
  | {
      ok: true;
      proposal: TerenaConstitutionalProposal;
      state: TerenaConstitutionalState;
      ratified: boolean;
    }
  | { ok: false; error: string } {
  const index = state.proposals.findIndex((row) => row.id === input.proposalId);
  if (index < 0) return { ok: false, error: "Proposal not found" };
  const current = state.proposals[index]!;
  const ratifiedDate = input.date;
  const ratifiedProposal: TerenaConstitutionalProposal = {
    ...current,
    status: "ratified",
    ratifiedTurn: input.turn,
  };
  const record: TerenaRatifiedAmendment = {
    proposalId: current.id,
    subjectId: current.subjectId,
    articleId: current.articleId,
    targetClauseId: current.targetClauseId,
    alternativeId: current.alternativeId,
    title: current.title,
    clauseText: current.clauseText,
    priorClauseText: current.priorClauseText,
    ratifiedTurn: input.turn,
    ratifiedDate,
    orderPatch: current.orderPatch,
  };
  const nextState: TerenaConstitutionalState = {
    proposals: state.proposals.map((row, i) => (i === index ? ratifiedProposal : row)),
    ratified: [...state.ratified, record],
  };
  return { ok: true, proposal: ratifiedProposal, ratified: true, state: nextState };
}
