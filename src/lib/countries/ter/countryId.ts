/** Terena country identity helpers kept in the country module, not route branches. */
export const TERENA_COUNTRY_ID = "TER";

export function isTerenaCountry(countryId: string | null | undefined): boolean {
  return countryId === TERENA_COUNTRY_ID;
}
