import type { Election } from "@/lib/db/types/election";
import type { CountryId } from "@/lib/constants/countriesCoreTables";
import type { CountryCandidateFilingProvider, CountryElections } from "./contract";

const loaders: Partial<
  Record<CountryId, () => Promise<NonNullable<CountryElections["candidateFiling"]>>>
> = {
  TER: async () => (await import("./ter/elections/presidentialFiling")).TER_CANDIDATE_FILING,
};

export async function loadCountryCandidateFiling(
  election: Pick<Election, "countryId" | "electionType">
): Promise<CountryCandidateFilingProvider | undefined> {
  const loader = election.countryId ? loaders[election.countryId] : undefined;
  return loader ? (await loader())[election.electionType] : undefined;
}
