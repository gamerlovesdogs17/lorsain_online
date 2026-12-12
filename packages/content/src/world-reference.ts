/**
 * International reference content. Import does not enable foreign gameplay.
 */
import countriesJson from "../world/world_countries.json" with { type: "json" };
import leadersJson from "../world/world_leaders.json" with { type: "json" };
import organizationsJson from "../terena/terena_organizations.json" with { type: "json" };

export type WorldCountry = {
  id: string;
  name: string;
  region?: string;
  government?: string;
  powerTier?: string;
  alignment?: string;
  relationWithTerena?: string;
  population?: number;
};

export type WorldLeader = {
  id: string;
  countryId: string;
  name: string;
  title: string;
  sinceYear?: number;
};

export type InterestOrganization = {
  id: string;
  name: string;
  type: string;
  lean?: string;
  strength?: number;
  issues?: string[];
  leanPartyIds?: string[];
};

type RawCountry = {
  id: string;
  name: string;
  region?: string;
  government?: string;
  power_tier?: string;
  alignment?: string;
  relation_with_terena?: string | number;
  population?: number;
  population_millions?: number;
};

export const WORLD_COUNTRIES: WorldCountry[] = (
  (countriesJson as unknown as { countries: RawCountry[] }).countries ?? []
).map((c) => ({
  id: c.id,
  name: c.name,
  region: c.region,
  government: c.government,
  powerTier: c.power_tier,
  alignment: c.alignment,
  relationWithTerena:
    c.relation_with_terena == null ? undefined : String(c.relation_with_terena),
  population: c.population ?? c.population_millions,
}));

export const WORLD_LEADERS: WorldLeader[] = (
  (leadersJson as unknown as {
    leaders: Array<{
      id: string;
      country_id: string;
      name: string;
      title: string;
      since_year?: number;
    }>;
  }).leaders ?? []
).map((l) => ({
  id: l.id,
  countryId: l.country_id,
  name: l.name,
  title: l.title,
  sinceYear: l.since_year,
}));

export const TERENA_ORGANIZATIONS: InterestOrganization[] = (
  (organizationsJson as unknown as {
    organizations: Array<{
      id: string;
      name: string;
      type: string;
      lean?: string;
      strength?: number;
      issues?: string[];
      lean_party_ids?: string[];
    }>;
  }).organizations ?? []
).map((o) => ({
  id: o.id,
  name: o.name,
  type: o.type,
  lean: o.lean,
  strength: o.strength,
  issues: o.issues,
  leanPartyIds: o.lean_party_ids,
}));

export function getCountryById(id: string): WorldCountry | undefined {
  return WORLD_COUNTRIES.find((c) => c.id === id);
}

export function countryDisplayName(id: string | null | undefined): string {
  if (!id) return "Unknown country";
  return getCountryById(id)?.name ?? "Unknown country";
}
