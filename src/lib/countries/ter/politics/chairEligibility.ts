/**
 * Pure Terena faction-chair candidacy eligibility.
 *
 * A chair must be an active member of the faction and may not chair a second
 * faction at the same time. It does not add any office or resource.
 */
export function terenaFactionChairCandidacyEligibility(facts: {
  activeMember: boolean;
  chairsOtherCaucus: boolean;
}): { eligible: boolean; reason?: string } {
  if (!facts.activeMember)
    return { eligible: false, reason: "Only active faction members may run for chair." };
  if (facts.chairsOtherCaucus)
    return {
      eligible: false,
      reason: "A faction chair may not chair a second faction at the same time.",
    };
  return { eligible: true };
}
