/**
 * Live constitutional amendment catalogue - adapted from the original full subject set.
 * Alternatives that claim unenforceable mechanics are selectable=false with a short reason.
 */
import constitutionDoc from "../../terena/terena_constitution.json";
import {
  CONSTITUTION_CHANGE_SUBJECTS,
  constitutionSubjectById,
  type ConstitutionChangeAlternative,
  type ConstitutionChangeSubject,
} from "./constitutionChanges";
import {
  emptyConstitutionalOrder,
  type ConstitutionalOrderState,
  type ConstitutionalMetricEffects,
} from "./constitutionalOrder";

export type AmendmentAlternativeSummary = {
  id: string;
  label: string;
  proposedClauseText: string;
  mechanicalEffects: string[];
  isFounding: boolean;
  selectable: boolean;
  unavailableReason?: string;
  orderPatch?: Partial<ConstitutionalOrderState>;
  rulePatch?: ConstitutionChangeAlternative["rulePatch"];
  metricEffects?: ConstitutionalMetricEffects;
  /** Founding Art XII: every non-founding amendment needs provincial ratification. */
  requiresProvincialRatification: boolean;
};

export type AmendmentSubjectSummary = {
  id: string;
  articleId: string;
  sectionId: string;
  targetClauseId: string;
  subject: string;
  foundingAlternativeId: string;
  clauseValid: boolean;
  clauseValidationNote?: string;
  alternatives: AmendmentAlternativeSummary[];
};

const ENFORCEABLE_ORDER_KEYS = new Set<string>(Object.keys(emptyConstitutionalOrder()));

const ENFORCEABLE_RULE_KEYS = new Set([
  "assembly_term_years",
  "presidential_term_limit",
  "court_term_years",
  "veto_override_fraction",
]);

/** Mechanics we do not yet run in multiplayer - alternatives depending only on these are disabled. */
const UNSUPPORTED_MECHANICS = [
  /referendum/i,
  /national popular vote/i,
  /interlock/i,
  /hard[- ]?core/i,
  /sole legal party designation gameplay/i,
];

function clauseExists(articleId: string, sectionId: string, clauseId: string): boolean {
  const doc = constitutionDoc as {
    articles?: Array<Record<string, unknown>>;
    document?: { articles?: Array<Record<string, unknown>> };
  };
  const articles = doc.document?.articles ?? doc.articles ?? [];
  const article = articles.find((a) => a.id === articleId);
  if (!article) return false;
  const sections = (article.sections as Array<Record<string, unknown>> | undefined) ?? [];
  const section = sections.find((s) => s.id === sectionId);
  if (!section) return false;
  const clauses = (section.clauses as Array<Record<string, unknown>> | undefined) ?? [];
  return clauses.some((c) => c.id === clauseId);
}

function assessAlternative(
  alt: ConstitutionChangeAlternative,
  foundingId: string,
): AmendmentAlternativeSummary {
  const isFounding = alt.id === foundingId;
  const orderPatch = alt.orderPatch as Partial<ConstitutionalOrderState> | undefined;
  const rulePatch = alt.rulePatch;

  let selectable = !isFounding;
  let unavailableReason: string | undefined;

  if (!isFounding) {
    const patchKeys = orderPatch ? Object.keys(orderPatch) : [];
    const unknownOrder = patchKeys.filter((k) => !ENFORCEABLE_ORDER_KEYS.has(k));
    const ruleKeys = rulePatch ? Object.keys(rulePatch) : [];
    const unknownRules = ruleKeys.filter((k) => !ENFORCEABLE_RULE_KEYS.has(k));

    if (unknownOrder.length || unknownRules.length) {
      selectable = false;
      unavailableReason = "Some advertised institutional effects are not yet enforced in multiplayer.";
    }

    const effectsText = [...alt.mechanicalEffects, alt.label].join(" ");
    if (UNSUPPORTED_MECHANICS.some((re) => re.test(effectsText))) {
      // Referendum / interlock / hard-core paths need dedicated systems.
      if (
        /referendum/i.test(effectsText) ||
        /interlock/i.test(effectsText) ||
        /hard[- ]?core/i.test(effectsText)
      ) {
        selectable = false;
        unavailableReason =
          unavailableReason ??
          "This alternative needs referendum or entrenchment gameplay that is not available yet.";
      }
    }

    // Must have at least one enforceable patch or metric effect to ratify honestly.
    const hasEnforceable =
      (orderPatch && Object.keys(orderPatch).length > 0) ||
      (rulePatch && Object.keys(rulePatch).length > 0) ||
      (alt.metricEffects && Object.keys(alt.metricEffects).length > 0);
    if (!hasEnforceable) {
      selectable = false;
      unavailableReason =
        "This alternative has no enforceable order, rule, or metric effects and cannot be ratified.";
    }

    // Claims without any patch backing specific numeric institutions.
    if (
      /48 in-game months|four-year presidential|360 members|three hundred sixty/i.test(effectsText) &&
      !rulePatch?.assembly_term_years &&
      !orderPatch
    ) {
      selectable = false;
      unavailableReason =
        "Advertised institutional change is not wired to live term or seat configuration.";
    }
  }

  return {
    id: alt.id,
    label: alt.label,
    proposedClauseText: alt.proposedClauseText,
    mechanicalEffects: alt.mechanicalEffects,
    isFounding,
    selectable: isFounding ? false : selectable,
    unavailableReason: isFounding ? undefined : unavailableReason,
    orderPatch,
    rulePatch,
    metricEffects: alt.metricEffects,
    requiresProvincialRatification: true,
  };
}

function adaptSubject(subject: ConstitutionChangeSubject): AmendmentSubjectSummary {
  const valid = clauseExists(subject.articleId, subject.sectionId, subject.targetClauseId);
  return {
    id: subject.id,
    articleId: subject.articleId,
    sectionId: subject.sectionId,
    targetClauseId: subject.targetClauseId,
    subject: subject.subject,
    foundingAlternativeId: subject.foundingAlternativeId,
    clauseValid: valid,
    clauseValidationNote: valid
      ? undefined
      : "Target clause id does not match the canonical Constitution document.",
    alternatives: subject.alternatives.map((a) => assessAlternative(a, subject.foundingAlternativeId)),
  };
}

export const AMENDMENT_SUBJECTS: readonly AmendmentSubjectSummary[] =
  CONSTITUTION_CHANGE_SUBJECTS.map(adaptSubject);

export function amendmentSubjectsByArticle(): Record<string, AmendmentSubjectSummary[]> {
  const map: Record<string, AmendmentSubjectSummary[]> = {};
  for (const s of AMENDMENT_SUBJECTS) {
    (map[s.articleId] ??= []).push(s);
  }
  return map;
}

export function findAmendmentAlternative(subjectId: string, alternativeId: string) {
  const subject = AMENDMENT_SUBJECTS.find((s) => s.id === subjectId);
  if (!subject) {
    const raw = constitutionSubjectById(subjectId);
    if (!raw) return null;
    const adapted = adaptSubject(raw);
    const alternative = adapted.alternatives.find((a) => a.id === alternativeId);
    if (!alternative) return null;
    return { subject: adapted, alternative };
  }
  const alternative = subject.alternatives.find((a) => a.id === alternativeId);
  if (!alternative) return null;
  return { subject, alternative };
}

export { CONSTITUTION_CHANGE_SUBJECTS } from "./constitutionChanges";
export {
  emptyConstitutionalOrder,
  amendmentThresholds,
  type ConstitutionalOrderState,
} from "./constitutionalOrder";
