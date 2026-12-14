/**
 * Terena's reference atlas names the canonical provinces, constituencies and cities.
 * TER_ATLAS describes the opening world without creating live election results.
 */
import geography from "./data/terena_geography.json";
import cities from "./data/terena_cities.json";
import scenario from "./data/scenario_terena_2028.json";
import { buildReferenceAtlas } from "@/lib/maps/rules/referenceAtlas";

export const TER_ATLAS = buildReferenceAtlas({
  countryId: geography.country.id,
  name: geography.country.name,
  capital: geography.country.capital,
  referenceDate: scenario.date,
  population: geography.country.population,
  assemblySeats: geography.country.assembly_seats,
  provinceGeoUrl: "/maps/ter-provinces.json",
  constituencyGeoUrl: "/maps/ter-constituencies.json",
  provinces: geography.provinces.map(({ id, name, population }) => ({ id, name, population })),
  constituencies: geography.constituencies.map((district) => ({
    id: district.id,
    name: district.name,
    population: district.population,
    seats: district.seats,
    provinceIds: district.province_population_shares.map((province) => province.province_id),
  })),
  cities: cities.cities.map((city) => ({
    id: city.id,
    name: city.name,
    provinceId: city.province_id,
    capital: city.capital,
  })),
});
