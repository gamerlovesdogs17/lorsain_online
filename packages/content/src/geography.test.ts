import { describe, expect, it } from "vitest";
import {
  ASSEMBLY_SEATS_FROM_CONSTITUENCIES,
  CANON_CONSTITUENCIES,
  CANON_COUNTRY,
  CONSTITUENCY_COUNT,
  PROVINCE_COUNT,
  getProvince,
} from "./geography";
import {
  cityDisplayName,
  constituencyDisplayName,
  listNamedCities,
  listNamedConstituencies,
  listNamedProvinces,
  listNamedRivers,
  listNamedRoutes,
  provinceDisplayName,
} from "./geographic-names";
import { ASSEMBLY_SEAT_TOTAL, CANON_PARTIES, MAJORITY_THRESHOLD } from "./parties";
import { PROVINCE_MAP_PATHS, CONSTITUENCY_MAP_PATHS } from "./map-paths";
import { CANON_CITIES } from "./cities";
import { WORLD_COUNTRIES, countryDisplayName } from "./world-reference";

describe("canon geography", () => {
  it("has 21 geographic units (20 provinces + Federal District)", () => {
    expect(PROVINCE_COUNT).toBe(21);
    expect(CANON_COUNTRY.provinces).toBe(20);
    expect(CANON_COUNTRY.capital_districts).toBe(1);
    expect(getProvince("FDV")?.name).toMatch(/Federal District/);
    expect(getProvince("P09")?.name).toBe("Aurel");
  });

  it("has 48 constituencies totaling 420 seats", () => {
    expect(CONSTITUENCY_COUNT).toBe(48);
    expect(ASSEMBLY_SEATS_FROM_CONSTITUENCIES).toBe(420);
    expect(CANON_COUNTRY.assembly_seats).toBe(420);
    expect(CANON_COUNTRY.capital).toBe("Valen");
  });

  it("gives every constituency a distinct player-facing name", () => {
    const names = CANON_CONSTITUENCIES.map((c) => c.name);
    expect(names.every((n) => typeof n === "string" && n.length > 2)).toBe(true);
    expect(new Set(names).size).toBe(48);
    expect(names.some((n) => /^C\d/i.test(n))).toBe(false);
    expect(constituencyDisplayName("C044")).toBe("Southmark–Solenne");
    expect(provinceDisplayName("FDV")).toMatch(/Federal District/);
    expect(provinceDisplayName("P01")).toBe("Solenne");
  });
});

describe("canon parties", () => {
  it("sums to 420 seats with majority 211", () => {
    expect(CANON_PARTIES).toHaveLength(7);
    expect(ASSEMBLY_SEAT_TOTAL).toBe(420);
    expect(MAJORITY_THRESHOLD).toBe(211);
  });

  it("matches locked colours and seat counts", () => {
    const byShort = Object.fromEntries(CANON_PARTIES.map((p) => [p.short, p]));
    expect(byShort.LAB?.assembly_seats).toBe(128);
    expect(byShort.LAB?.color).toBe("#c94b4b");
    expect(byShort.NU?.assembly_seats).toBe(110);
    expect(byShort.CR?.assembly_seats).toBe(69);
    expect(byShort.GRN?.assembly_seats).toBe(41);
    expect(byShort.RL?.assembly_seats).toBe(35);
    expect(byShort.PM?.assembly_seats).toBe(29);
    expect(byShort.IND?.assembly_seats).toBe(8);
  });

  it("includes Reform Labour caucus", () => {
    const labour = CANON_PARTIES.find((p) => p.short === "LAB");
    expect(labour?.factions.some((f) => f.name === "Reform Labour")).toBe(true);
  });
});

describe("province map paths", () => {
  it("covers all 21 geographic units", () => {
    expect(PROVINCE_MAP_PATHS).toHaveLength(21);
    expect(PROVINCE_MAP_PATHS.some((p) => p.id === "FDV")).toBe(true);
    expect(PROVINCE_MAP_PATHS.every((p) => p.d.length > 10)).toBe(true);
  });
});
describe("constituency map paths", () => {
  it("covers all 48 STV constituencies", () => {
    expect(CONSTITUENCY_MAP_PATHS).toHaveLength(48);
    expect(CONSTITUENCY_MAP_PATHS.every((p) => p.d.length > 10)).toBe(true);
    expect(CONSTITUENCY_MAP_PATHS.reduce((s, p) => s + p.seats, 0)).toBe(420);
  });
});

describe("geographic naming registry completeness", () => {
  it("lists provinces, constituencies, cities, rivers and routes with real names", () => {
    expect(listNamedProvinces()).toHaveLength(21);
    expect(listNamedConstituencies()).toHaveLength(48);
    expect(listNamedCities().length).toBeGreaterThanOrEqual(18);
    expect(listNamedRivers().length).toBeGreaterThanOrEqual(5);
    expect(listNamedRoutes().length).toBeGreaterThanOrEqual(5);
    expect(listNamedCities().every((c) => c.name.length > 1 && !/^C\d/i.test(c.name))).toBe(true);
    expect(listNamedRivers().every((r) => r.name.length > 1)).toBe(true);
    expect(CANON_CITIES).toHaveLength(18);
    expect(cityDisplayName(CANON_CITIES[0]!.id)).toBe(CANON_CITIES[0]!.name);
  });

  it("names world countries for reference pages", () => {
    expect(WORLD_COUNTRIES.length).toBeGreaterThanOrEqual(40);
    expect(countryDisplayName(WORLD_COUNTRIES[0]!.id)).toBe(WORLD_COUNTRIES[0]!.name);
    expect(countryDisplayName("nope")).toBe("Unknown country");
  });
});
