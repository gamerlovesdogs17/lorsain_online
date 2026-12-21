/**
 * Country-neutral caucus chair candidacy integrity rule.
 *
 * A chair must be an active member of the caucus and may not chair a second
 * caucus at the same time. It does not add any office or resource.
 */
export function caucusChairCandidacyEligibility(facts: {
  activeMember: boolean;
  chairsOtherCaucus: boolean;
}): { eligible: boolean; reason?: string } {
  if (!facts.activeMember)
    return { eligible: false, reason: "Only active caucus members may run for chair." };
  if (facts.chairsOtherCaucus)
    return {
      eligible: false,
      reason: "A caucus chair may not chair a second caucus at the same time.",
    };
  return { eligible: true };
}
