/**
 * Soft constitutionality assessment for catalogue-backed bills.
 * Uses founding Terena constitutional order defaults (competitive multiparty).
 */
import { optionForPolicyItem } from "./provisions";
import type { PolicyItem } from "./types";

export type BillConstitutionalityStatus =
  | "no_obvious_conflict"
  | "potential_rights_issue"
  | "potential_competence_issue"
  | "constitutionally_unavailable";

export type BillConstitutionalityAssessment = {
  status: BillConstitutionalityStatus;
  code?: string;
  message?: string;
  itemWarnings: Record<string, string>;
};

export type ConstitutionalOrderState = {
  partySystem: "competitive_multiparty" | "single_legal_party";
  civilLiberties:
    | "broad_political_expression"
    | "restricted_political_expression"
    | "security_qualified_liberties";
  provincialCompetence: "balanced" | "national_supremacy" | "strong_devolution";
  localGovernment: "shared" | "provincial_primary" | "nationally_directed";
};

/** Founding order for Terena at scenario start. */
export const FOUNDING_CONSTITUTIONAL_ORDER: ConstitutionalOrderState = {
  partySystem: "competitive_multiparty",
  civilLiberties: "broad_political_expression",
  provincialCompetence: "balanced",
  localGovernment: "shared",
};

type OptionRule = {
  provisionId: string;
  optionId: string;
  status: BillConstitutionalityStatus;
  code?: string;
  when: (order: ConstitutionalOrderState) => boolean;
  message: string;
};

const OPTION_RULES: readonly OptionRule[] = [
  {
    provisionId: "PROV_ELECTION_ADMIN",
    optionId: "sole_party_registration",
    status: "constitutionally_unavailable",
    code: "CONSTITUTIONALLY_UNAVAILABLE",
    when: (order) => order.partySystem === "competitive_multiparty",
    message:
      "Ordinary law cannot establish a single-party registration regime while the constitution requires competitive multiparty politics.",
  },
  {
    provisionId: "PROV_ELECTORAL_FORMULA",
    optionId: "open_multiparty_stv",
    status: "constitutionally_unavailable",
    code: "CONSTITUTIONALLY_UNAVAILABLE",
    when: (order) => order.partySystem === "single_legal_party",
    message:
      "Multiparty electoral administration is unavailable while the constitution recognizes only one legal party.",
  },
  {
    provisionId: "PROV_DONOR_DISCLOSURE",
    optionId: "rapid_disclosure",
    status: "potential_rights_issue",
    when: (order) =>
      order.civilLiberties === "restricted_political_expression" ||
      order.civilLiberties === "security_qualified_liberties",
    message:
      "Expanded campaign disclosure may intersect with constitutionally qualified political-expression rules.",
  },
  {
    provisionId: "PROV_SURVEILLANCE_WARRANT",
    optionId: "emergency_access_window",
    status: "potential_rights_issue",
    when: (order) =>
      order.civilLiberties === "restricted_political_expression" ||
      order.civilLiberties === "security_qualified_liberties",
    message:
      "Emergency communications access may raise civil-liberties concerns under the present constitutional charter.",
  },
  {
    provisionId: "PROV_REVENUE_DISCRETION",
    optionId: "broader_local_authority",
    status: "potential_competence_issue",
    when: (order) => order.provincialCompetence === "national_supremacy",
    message:
      "Broader provincial revenue powers may conflict with a constitution assigning national supremacy over finance.",
  },
  {
    provisionId: "PROV_HOUSING_APPROVALS",
    optionId: "national_zoning_override",
    status: "potential_competence_issue",
    when: (order) => order.provincialCompetence === "strong_devolution",
    message:
      "National zoning override may challenge a constitution with strong provincial planning competence.",
  },
];

const PROVINCIAL_COMPETENCE_SUBJECTS = new Set([
  "PROV_REVENUE_DISCRETION",
  "PROV_HOUSING_APPROVALS",
  "PROV_TRANSIT_ZONING",
  "PROV_PUBLIC_HOUSING",
  "PROV_RENT_POLICY",
  "PROV_FARMLAND_POLICY",
  "PROV_WATER_ENFORCEMENT",
]);

const LOCAL_GOVERNMENT_SUBJECTS = new Set([
  "PROV_HOUSING_APPROVALS",
  "PROV_TRANSIT_ZONING",
  "PROV_PUBLIC_HOUSING",
  "PROV_RENT_POLICY",
]);

const LIBERTY_SENSITIVE_ISSUES = new Set(["ISS_LIBERTY", "ISS_REFORM", "ISS_POLICING"]);

function worstStatus(
  a: BillConstitutionalityStatus,
  b: BillConstitutionalityStatus,
): BillConstitutionalityStatus {
  const rank: Record<BillConstitutionalityStatus, number> = {
    no_obvious_conflict: 0,
    potential_rights_issue: 1,
    potential_competence_issue: 1,
    constitutionally_unavailable: 2,
  };
  return rank[b] > rank[a] ? b : a;
}

export function assessBillConstitutionality(
  policyItems: readonly PolicyItem[],
  order: ConstitutionalOrderState = FOUNDING_CONSTITUTIONAL_ORDER,
): BillConstitutionalityAssessment {
  let status: BillConstitutionalityStatus = "no_obvious_conflict";
  let code: string | undefined;
  let message: string | undefined;
  const itemWarnings: Record<string, string> = {};

  for (const item of policyItems) {
    const key = item.provisionId ?? item.issueId;
    const option = optionForPolicyItem(item);
    if (item.provisionId && item.optionId) {
      for (const rule of OPTION_RULES) {
        if (rule.provisionId !== item.provisionId || rule.optionId !== item.optionId) continue;
        if (!rule.when(order)) continue;
        status = worstStatus(status, rule.status);
        if (rule.status === "constitutionally_unavailable") {
          code = rule.code ?? "CONSTITUTIONALLY_UNAVAILABLE";
          message = rule.message;
        } else {
          itemWarnings[key] = rule.message;
        }
      }
    }

    if (
      item.provisionId &&
      PROVINCIAL_COMPETENCE_SUBJECTS.has(item.provisionId) &&
      order.provincialCompetence === "national_supremacy" &&
      option &&
      option.direction > 0.4
    ) {
      status = worstStatus(status, "potential_competence_issue");
      itemWarnings[key] ??=
        "This provincial-policy choice may exceed ordinary-law competence under national supremacy.";
    }

    if (
      LIBERTY_SENSITIVE_ISSUES.has(item.issueId) &&
      (order.civilLiberties === "restricted_political_expression" ||
        order.civilLiberties === "security_qualified_liberties") &&
      option &&
      option.direction < -0.4
    ) {
      status = worstStatus(status, "potential_rights_issue");
      itemWarnings[key] ??=
        "This measure loosens safeguards in an area covered by qualified civil-liberties protections.";
    }

    if (
      item.provisionId &&
      LOCAL_GOVERNMENT_SUBJECTS.has(item.provisionId) &&
      order.localGovernment === "provincial_primary" &&
      option &&
      Math.abs(option.direction) > 0.3
    ) {
      status = worstStatus(status, "potential_competence_issue");
      itemWarnings[key] ??=
        "National legislation on local government subjects may exceed competence when provinces hold primary local authority.";
    }
  }

  const out: BillConstitutionalityAssessment = { status, itemWarnings };
  if (code) out.code = code;
  if (message) out.message = message;
  return out;
}

export function constitutionalityRejection(
  assessment: BillConstitutionalityAssessment,
): { code: string; message: string } | null {
  if (assessment.status !== "constitutionally_unavailable") return null;
  return {
    code: assessment.code ?? "CONSTITUTIONALLY_UNAVAILABLE",
    message:
      assessment.message ??
      "This bill conflicts with the current constitutional order and cannot be introduced as ordinary law.",
  };
}
