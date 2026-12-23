import type { NPP } from "@/lib/db/types/npp";
import { terenaGeneratedPoliticalBackground } from "@/lib/countries/ter/rules/politicalBackground";
import { terenaGeneratedPresidentialFacts } from "@/lib/countries/ter/rules/presidentialEligibility";
import { isTerenaCountryId } from "@/lib/countries/ter/countryScope";

/**
 * Attach native Terena identity records to a newly generated person. Called at
 * identity generation, never at election filing time.
 */
export function attachTerenaNativeIdentity(
  npp: NPP,
  input: { year: number; predecessorBackground?: string | null }
): NPP {
  if (!isTerenaCountryId(npp.countryId)) return npp;
  if (!npp.terenaBackground) {
    npp.terenaBackground = terenaGeneratedPoliticalBackground({
      identity: npp._id.toHexString(),
      predecessorBackground: input.predecessorBackground,
    });
  }
  if (npp.birthYear != null && !npp.terenaPresidentialFacts) {
    npp.terenaPresidentialFacts = terenaGeneratedPresidentialFacts({
      identity: npp._id.toHexString(),
      birthYear: npp.birthYear,
      attestedAsOf: `${input.year}-01-01`,
    });
  }
  return npp;
}
