/**
 * Lorsain is a single-country world. Terena is the only active simulated
 * country; other inherited country routes leave active gameplay.
 */
export function isActiveLorsainCountry(countryId: string): boolean {
  return countryId.toUpperCase() === "TER";
}
