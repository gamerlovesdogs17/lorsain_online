import type { CountryId } from "@/lib/constants/countriesCoreTables";
import { isUsElectoralState } from "@/lib/states/rules/seatSelectors";

/** Legacy US legislative rows omit countryId; foreign or unrecognized offices do not inherit it. */
export function officialIntegrityCountry(official: {
  countryId?: CountryId;
  officeType: string;
  state?: string;
}): CountryId | undefined {
  if (official.countryId) return official.countryId;
  return (official.officeType === "house" || official.officeType === "senate") &&
    typeof official.state === "string" &&
    isUsElectoralState(official.state)
    ? "US"
    : undefined;
}
