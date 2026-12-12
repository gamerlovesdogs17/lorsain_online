export * from "./types";
export {
  LEGISLATIVE_PROVISIONS,
  legislativeProvision,
  legislativeProvisionOption,
  policyItemForProvision,
  proposalOptionsFor,
  foundingOptionId,
  naturalBillCopy,
  isNoOpProvisionChoice,
  provisionForPolicyItem,
  optionForPolicyItem,
  defaultProvisionOptionId,
  concretePolicyItem,
  type LegislativeProvisionDefinition,
  type LegislativeProvisionOption,
} from "./provisions";
export {
  assessBillConstitutionality,
  constitutionalityRejection,
  FOUNDING_CONSTITUTIONAL_ORDER,
  type BillConstitutionalityAssessment,
  type BillConstitutionalityStatus,
  type ConstitutionalOrderState,
} from "./constitutionality";

import { LEGISLATIVE_PROVISIONS } from "./provisions";

export function provisionsByCategory() {
  const map: Record<string, (typeof LEGISLATIVE_PROVISIONS)[number][]> = {};
  for (const p of LEGISLATIVE_PROVISIONS) {
    (map[p.category] ??= []).push(p);
  }
  return map;
}

export function listProvisionCategories(): string[] {
  return [...new Set(LEGISLATIVE_PROVISIONS.map((p) => p.category))].sort();
}
