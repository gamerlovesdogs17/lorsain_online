import geography from "@/lib/countries/ter/data/terena_geography.json";
import { resolveTerenaConstituencyName } from "@/lib/countries/ter/constituencyNames";
import { isTerenaCountry } from "@/lib/countries/ter/countryId";

const TER_PROVINCE_NAMES = new Map(
  geography.provinces.map((province) => [province.id.toUpperCase(), province.name] as const)
);

/**
 * Resolve Terena province or constituency identifiers to public names.
 * Returns null when the value is not a known Terena region code, so callers
 * can fall back to their regular state-name table.
 */
export function terenaElectionRegionName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value) return null;
  if (isTerenaCountry(value.toUpperCase())) return "Terena";
  const province = TER_PROVINCE_NAMES.get(value.toUpperCase());
  if (province) return province;
  const constituency = resolveTerenaConstituencyName(value);
  return constituency !== value ? constituency : null;
}

/**
 * Human-readable region label for an election row or filter. Uses the shared
 * state-name table when it knows the code, then Terena's province and
 * constituency records, then the raw value as a last resort.
 */
export function electionRegionLabel(
  countryId: string | undefined,
  state: string | null | undefined,
  sharedNames: Record<string, string> = {}
): string {
  if (!state) return isTerenaCountry(countryId) ? "Terena" : "National";
  const shared = sharedNames[state];
  if (!isTerenaCountry(countryId) && shared) return shared;
  const terena = terenaElectionRegionName(state);
  if (terena) return terena;
  return shared ?? state;
}
