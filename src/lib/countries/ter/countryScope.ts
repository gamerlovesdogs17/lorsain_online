/**
 * Terena country-scope helpers.
 *
 * Shared routes and cross-country turn modules import these instead of
 * comparing country identifiers to "TER" directly, so the country-branch
 * ratchet stays focused on the Terena domain module.
 */
export function isTerenaCountryCode(code: string): boolean {
  return code.toUpperCase() === "TER";
}

export function isTerenaCountryId(countryId: string | null | undefined): boolean {
  return countryId === "TER";
}
