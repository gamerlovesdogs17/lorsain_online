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

/**
 * Order fields that live systems actually obey (constitutionality gate, amendment process).
 * Storing any other order key alone is not enough for selectable ratification.
 */
const LIVE_ENFORCED_ORDER_KEYS = new Set([
  "amendmentProcess",
  "provincialCompetence",
  "partySystem",
  "civilLiberties",
  "localGovernment",
]);

/** Rule patches wired into eligibility / override thresholds / election cadence. */
const LIVE_ENFORCED_RULE_KEYS = new Set([
  "assembly_term_years",
  "presidential_term_limit",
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
    const patchKeys = orderPatch ? Object.keys(orderPatch).filter((k) => k !== "clauseTexts") : [];
    const ruleKeys = rulePatch ? Object.keys(rulePatch) : [];
    const liveOrder = patchKeys.filter((k) => LIVE_ENFORCED_ORDER_KEYS.has(k));
    const liveRules = ruleKeys.filter((k) => LIVE_ENFORCED_RULE_KEYS.has(k));
    const deadOrder = patchKeys.filter((k) => !LIVE_ENFORCED_ORDER_KEYS.has(k));
    const deadRules = ruleKeys.filter((k) => !LIVE_ENFORCED_RULE_KEYS.has(k));

    const effectsText = [...alt.mechanicalEffects, alt.label].join(" ");
    if (UNSUPPORTED_MECHANICS.some((re) => re.test(effectsText))) {
      if (
        /referendum/i.test(effectsText) ||
        /interlock/i.test(effectsText) ||
        /hard[- ]?core/i.test(effectsText)
      ) {
        selectable = false;
        unavailableReason =
          "This alternative needs referendum or entrenchment gameplay that is not available yet.";
      }
    }

    // Every order/rule key must be live-enforced; metric-only alternatives cannot ratify.
    if (deadOrder.length > 0 || deadRules.length > 0 || (liveOrder.length === 0 && liveRules.length === 0)) {
      selectable = false;
      unavailableReason =
        unavailableReason ??
        "Advertised effects are not yet obeyed by live institutions, so this alternative cannot be ratified.";
    }

    if (
      /48 in-game months|four-year presidential|360 members|three hundred sixty/i.test(effectsText) &&
      !rulePatch?.assembly_term_years &&
      !rulePatch?.presidential_term_limit
    ) {
      selectable = false;
      unavailableReason =
        "Advertised institutional change is not wired to live term or seat configuration.";
    }

    if (/court tenure|judicial term|court_term/i.test(effectsText) && !LIVE_ENFORCED_RULE_KEYS.has("court_term_years")) {
      if (ruleKeys.includes("court_term_years")) {
        selectable = false;
        unavailableReason = "Court tenure changes are not yet enforced by the judicial appointment system.";
      }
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
