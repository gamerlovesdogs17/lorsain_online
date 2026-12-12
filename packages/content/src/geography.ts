import geographyJson from "../terena/terena_geography.json" with { type: "json" };

export type CanonProvince = {
  id: string;
  name: string;
  population: number;
  population_share: number;
  svg_path_id: string;
  country_id: string;
};

export type CanonConstituency = {
  id: string;
  /** Player-facing constituency name (never lead UI with the id). */
  name: string;
  district_number: number;
  population: number;
  seats: number;
  country_id: string;
  plurality_province_id: string;
  plurality_province_name: string;
  crosses_province_boundaries: boolean;
  svg_path_id: string;
  province_population_shares: Array<{ province_id: string; share: number }>;
};

export type CanonCountry = {
  id: string;
  name: string;
  population: number;
  capital: string;
  assembly_seats: number;
  constituencies: number;
  provinces: number;
  capital_districts: number;
};

const geo = geographyJson as {
  country: CanonCountry;
  provinces: CanonProvince[];
  constituencies: CanonConstituency[];
};

export const CANON_COUNTRY = geo.country;
export const CANON_PROVINCES = geo.provinces;
export const CANON_CONSTITUENCIES = geo.constituencies;
export const PROVINCE_COUNT = CANON_PROVINCES.length;
export const CONSTITUENCY_COUNT = CANON_CONSTITUENCIES.length;
export const ASSEMBLY_SEATS_FROM_CONSTITUENCIES = CANON_CONSTITUENCIES.reduce(
  (sum, c) => sum + c.seats,
  0,
);

export function getProvince(id: string): CanonProvince | undefined {
  return CANON_PROVINCES.find((p) => p.id === id);
}

export function getConstituency(id: string): CanonConstituency | undefined {
  return CANON_CONSTITUENCIES.find((c) => c.id === id);
}