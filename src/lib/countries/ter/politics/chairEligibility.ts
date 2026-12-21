import { caucusChairCandidacyEligibility } from "@/lib/elections/party/chairCandidacyEligibility";

/**
 * Terena faction-chair candidacy eligibility. Terena calls caucuses factions;
 * the underlying integrity rule is shared across caucus chair elections.
 */
export function terenaFactionChairCandidacyEligibility(facts: {
  activeMember: boolean;
  chairsOtherCaucus: boolean;
}): { eligible: boolean; reason?: string } {
  return caucusChairCandidacyEligibility(facts);
}
