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

const ENFORCED_ORDER_KEYS = new Set(["amendmentProcess", "entrenchment"]);
const SUPPORTED_AMENDMENT_PROCESSES = new Set([
  "assembly_two_thirds_plus_13_provinces",
  "assembly_three_fifths_plus_11_provinces",
  "assembly_three_quarters_only",
]);
const SUPPORTED_ENTRENCHMENT = new Set(["heightened_threshold", "hard_core"]);

export type TerenaAmendmentAlternativeView = ConstitutionChangeAlternative & {
  isFounding: boolean;
  selectable: boolean;
  unavailableReason?: string;
};

export type TerenaAmendmentSubjectView = Omit<ConstitutionChangeSubject, "alternatives"> & {
  alternatives: TerenaAmendmentAlternativeView[];
};

function alternativeAvailability(
  subject: ConstitutionChangeSubject,
  alternative: ConstitutionChangeAlternative
): { selectable: boolean; unavailableReason?: string } {
  if (alternative.id === subject.foundingAlternativeId) {
    return { selectable: false, unavailableReason: "Founding text is the current baseline." };
  }
  const patch = alternative.orderPatch ?? {};
  const keys = Object.keys(patch);
  if (keys.length === 0) {
    return { selectable: false, unavailableReason: "No operative institution is wired yet." };
  }
  for (const key of keys) {
    if (!ENFORCED_ORDER_KEYS.has(key)) {
      return { selectable: false, unavailableReason: "No operative institution is wired yet." };
    }
  }
  if (
    patch.amendmentProcess !== undefined &&
    !SUPPORTED_AMENDMENT_PROCESSES.has(patch.amendmentProcess)
  ) {
    return { selectable: false, unavailableReason: "National referendum is not implemented yet." };
  }
  if (patch.entrenchment !== undefined && !SUPPORTED_ENTRENCHMENT.has(patch.entrenchment)) {
    return {
      selectable: false,
      unavailableReason: "Election interlock and core referendum are not implemented yet.",
    };
  }
  return { selectable: true };
}

/** Full 21-subject catalogue. Unsupported alternatives stay visible but cannot be proposed. */
export function terenaAmendmentCatalogue(): readonly TerenaAmendmentSubjectView[] {
  return CONSTITUTION_CHANGE_SUBJECTS.map((subject) => ({
    ...subject,
    alternatives: subject.alternatives.map((alternative) => {
      const availability = alternativeAvailability(subject, alternative);
      return {
        ...alternative,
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
    Object.assign(order, record.orderPatch);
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
    orderPatch: { ...(found.alternative.orderPatch ?? {}) },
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
  input: { proposalId: string; forSeats: number; againstSeats: number; turn: number; date?: string }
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
    date: input.date ?? null,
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
  input: { proposalId: string; turn: number; date: string | null }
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
  const ratifiedDate = input.date ?? new Date().toISOString().slice(0, 10);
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
