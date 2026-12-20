import { isTerenaCountry } from "../countryId";

/** Country ids whose national party leadership contests include Terena NPP voters. */
export function terenaNppVoterCountries(
  elections: readonly { countryId?: string | null }[]
): string[] {
  const countries = new Set<string>();
  for (const election of elections) {
    const country = election.countryId ?? "US";
    if (isTerenaCountry(country)) countries.add(country);
  }
  return [...countries];
}
