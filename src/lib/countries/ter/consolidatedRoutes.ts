import { isTerenaCountry } from "./countryId";

export type TerenaConsolidatedPage =
  "overview" | "legislature" | "parties" | "executive" | "elections";

const PAGE_TARGETS: Record<TerenaConsolidatedPage, string> = {
  overview: "/politics",
  legislature: "/assembly/legislation",
  parties: "/parties",
  executive: "/government",
  elections: "/elections",
};

/**
 * Legacy country-scoped pages that moved into the shared Terena institutions.
 * Returns the consolidated destination, or null for other countries and codes.
 */
export function terenaConsolidatedRedirect(
  countryId: string | null | undefined,
  page: TerenaConsolidatedPage
): string | null {
  if (!isTerenaCountry(countryId?.toUpperCase())) return null;
  return PAGE_TARGETS[page];
}
