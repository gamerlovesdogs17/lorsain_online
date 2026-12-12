/**
 * Browseable + playable constitutional amendment subjects (Phase 5B.1).
 * Alternatives may carry orderPatch applied on ratification.
 */
import type { ConstitutionalOrderState } from "../legislature/constitutionality";

export type AmendmentAlternativeSummary = {
  id: string;
  label: string;
  proposedClauseText: string;
  mechanicalEffects: string[];
  isFounding: boolean;
  orderPatch?: Partial<ConstitutionalOrderState>;
  requiresProvincialRatification?: boolean;
};

export type AmendmentSubjectSummary = {
  id: string;
  articleId: string;
  sectionId: string;
  targetClauseId: string;
  subject: string;
  foundingAlternativeId: string;
  alternatives: AmendmentAlternativeSummary[];
};

/** Curated subjects covering each article for browsing and live propose/vote gameplay. */
export const AMENDMENT_SUBJECTS: readonly AmendmentSubjectSummary[] = [
  {
    id: "art1_republic_form",
    articleId: "ARTICLE_I",
    sectionId: "ARTICLE_I_SECTION_1",
    targetClauseId: "ART_I_S1_C1",
    subject: "Form of the republic",
    foundingAlternativeId: "unitary_republic",
    alternatives: [
      {
        id: "unitary_republic",
        label: "Unitary constitutional republic",
        proposedClauseText:
          "Terena is a unitary constitutional republic. Sovereignty resides in the people and is exercised through the institutions established by this Constitution.",
        mechanicalEffects: ["Founding baseline", "No change to federal structure"],
        isFounding: true,
      },
      {
        id: "federal_republic",
        label: "Federal constitutional republic",
        proposedClauseText:
          "Terena is a federal constitutional republic. Sovereignty is shared between the national government and the provinces as provided by this Constitution.",
        mechanicalEffects: [
          "Strengthens provincial constitutional standing",
          "Requires provincial ratification",
        ],
        isFounding: false,
        orderPatch: { provincialCompetence: "strong_devolution" },
        requiresProvincialRatification: true,
      },
    ],
  },
  {
    id: "art3_presidential_term",
    articleId: "ARTICLE_III",
    sectionId: "ARTICLE_III_SECTION_1",
    targetClauseId: "ART_III_S1_C1",
    subject: "Presidential term length",
    foundingAlternativeId: "term_five_years",
    alternatives: [
      {
        id: "term_five_years",
        label: "Five-year presidential term",
        proposedClauseText: "The President is elected for a term of five years.",
        mechanicalEffects: ["Founding baseline (60 in-game months)"],
        isFounding: true,
      },
      {
        id: "term_four_years",
        label: "Four-year presidential term",
        proposedClauseText: "The President is elected for a term of four years.",
        mechanicalEffects: ["Shortens presidential cycle to 48 in-game months"],
        isFounding: false,
      },
    ],
  },
  {
    id: "art5_assembly_size_note",
    articleId: "ARTICLE_V",
    sectionId: "ARTICLE_V_SECTION_1",
    targetClauseId: "ART_V_S1_C1",
    subject: "Assembly composition reference",
    foundingAlternativeId: "assembly_420",
    alternatives: [
      {
        id: "assembly_420",
        label: "Four hundred twenty members",
        proposedClauseText:
          "The National Assembly consists of four hundred twenty members elected as provided by law.",
        mechanicalEffects: ["Founding baseline seat count"],
        isFounding: true,
      },
      {
        id: "assembly_360",
        label: "Three hundred sixty members",
        proposedClauseText:
          "The National Assembly consists of three hundred sixty members elected as provided by law.",
        mechanicalEffects: ["Reduces chamber size; requires electoral law alignment"],
        isFounding: false,
      },
    ],
  },
  {
    id: "art8_rights_expression",
    articleId: "ARTICLE_VIII",
    sectionId: "ARTICLE_VIII_SECTION_2",
    targetClauseId: "ART_VIII_S2_C1",
    subject: "Political expression",
    foundingAlternativeId: "broad_expression",
    alternatives: [
      {
        id: "broad_expression",
        label: "Broad political expression",
        proposedClauseText:
          "Everyone has the right to freedom of political expression, association, and peaceful assembly, subject only to such limitations as are prescribed by law and necessary in a democratic society.",
        mechanicalEffects: ["Founding civil-liberties baseline"],
        isFounding: true,
        orderPatch: { civilLiberties: "broad_political_expression" },
      },
      {
        id: "security_qualified",
        label: "Security-qualified expression",
        proposedClauseText:
          "Freedom of political expression, association, and assembly may be limited by law where necessary for national security, public order, or the rights of others, subject to judicial review.",
        mechanicalEffects: ["Qualifies speech rights; affects constitutionality soft warnings"],
        isFounding: false,
        orderPatch: { civilLiberties: "security_qualified_liberties" },
      },
    ],
  },
];

export function amendmentSubjectsByArticle(): Record<string, AmendmentSubjectSummary[]> {
  const map: Record<string, AmendmentSubjectSummary[]> = {};
  for (const s of AMENDMENT_SUBJECTS) {
    (map[s.articleId] ??= []).push(s);
  }
  return map;
}

export function findAmendmentAlternative(subjectId: string, alternativeId: string) {
  const subject = AMENDMENT_SUBJECTS.find((s) => s.id === subjectId);
  if (!subject) return null;
  const alternative = subject.alternatives.find((a) => a.id === alternativeId);
  if (!alternative) return null;
  return { subject, alternative };
}
