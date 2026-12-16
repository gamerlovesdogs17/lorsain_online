import { countryHasFeature } from "@/lib/countries/rules/countryFeatures";
import { isTerenaRankedPresidentialElection } from "@/lib/countries/ter/rules/presidentialElection";
import type { Election } from "@/lib/db/types/election";

/** Only authored native ranked-ballot paths may initialize or accumulate rankings. */
export function supportsNativeRankedBallots(election?: Election | null): boolean {
  if (!election) return false;
  return (
    (countryHasFeature("ieElections", election.countryId) &&
      ["dail", "localCouncil"].includes(election.electionType)) ||
    isTerenaRankedPresidentialElection(election)
  );
}
