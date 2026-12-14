/**
 * Reference geography keeps provinces and electoral constituencies separate.
 * buildReferenceAtlas totals each layer independently and preserves border crossings.
 */
export interface AtlasProvince {
  id: string;
  name: string;
  population: number;
}

export interface AtlasConstituency {
  id: string;
  name: string;
  population: number;
  seats: number;
  provinceIds: string[];
}

export interface AtlasCity {
  id: string;
  name: string;
  provinceId: string;
  capital: boolean;
}

export interface ReferenceAtlasInput {
  countryId: string;
  name: string;
  capital: string;
  referenceDate: string;
  population: number;
  assemblySeats: number;
  provinceGeoUrl: string;
  constituencyGeoUrl: string;
  provinces: AtlasProvince[];
  constituencies: AtlasConstituency[];
  cities: AtlasCity[];
}

export interface ReferenceAtlas extends ReferenceAtlasInput {
  totals: {
    provincePopulation: number;
    constituencyPopulation: number;
    assemblySeats: number;
  };
}

export function buildReferenceAtlas(input: ReferenceAtlasInput): ReferenceAtlas {
  const provinceIds = new Set(input.provinces.map((province) => province.id));
  const constituencyIds = new Set(input.constituencies.map((district) => district.id));
  if (
    provinceIds.size !== input.provinces.length ||
    constituencyIds.size !== input.constituencies.length ||
    new Set(input.cities.map((city) => city.id)).size !== input.cities.length
  ) {
    throw new Error("Atlas identifiers must be unique within each layer");
  }
  const count = (value: number) => Number.isSafeInteger(value) && value >= 0;
  if (
    !count(input.population) ||
    !count(input.assemblySeats) ||
    input.provinces.some((province) => !count(province.population)) ||
    input.constituencies.some(
      (district) =>
        !count(district.population) ||
        !count(district.seats) ||
        district.provinceIds.length === 0 ||
        district.provinceIds.some((id) => !provinceIds.has(id))
    ) ||
    input.cities.some((city) => !provinceIds.has(city.provinceId))
  ) {
    throw new Error("Atlas counts and province associations must be valid");
  }
  const totals = {
    provincePopulation: input.provinces.reduce((sum, province) => sum + province.population, 0),
    constituencyPopulation: input.constituencies.reduce(
      (sum, district) => sum + district.population,
      0
    ),
    assemblySeats: input.constituencies.reduce((sum, district) => sum + district.seats, 0),
  };
  if (
    totals.provincePopulation !== input.population ||
    totals.constituencyPopulation !== input.population ||
    totals.assemblySeats !== input.assemblySeats
  ) {
    throw new Error("Atlas rows must reconcile to national population and Assembly seats");
  }
  const displayName = (name: string) => name.replace(/[\u2013\u2014]/g, "-");
  return {
    ...input,
    provinces: input.provinces.map((province) => ({
      ...province,
      name: displayName(province.name),
    })),
    constituencies: input.constituencies.map((district) => ({
      ...district,
      name: displayName(district.name),
    })),
    cities: input.cities.map((city) => ({ ...city, name: displayName(city.name) })),
    totals,
  };
}
