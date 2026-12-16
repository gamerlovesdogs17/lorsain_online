import { describe, expect, it } from "vitest";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import type { Db } from "mongodb";
import { getCountryCalendarLayer1Model } from "@/lib/seeds/international";
import { getCountrySubstrateForYear } from "@/lib/seeds/eraSubstrateForYear";
import { buildNationalSubstrate } from "@/lib/elections/engine/nationwideElectorate";
import { terenaOpeningRegions } from "./openingRegions";
import { terenaCensus2028, terenaPopulationRows } from "./population";
import { getTerModelForYear } from "./layer1Model";
import { seedTerenaElectorate } from "./seedElectorate";
import { withSessionDb } from "@/lib/db/sessionDb";
import { usesLegacyPresidentialCampaign } from "@/lib/countries/ru/rules/presidentialCampaign";
import type { Election } from "@/lib/db/types/election";
import { stateDemographicsCollection } from "@/lib/db/repositories/stateDemographics";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { statesCollection } from "@/lib/db/repositories/states";

const now = new Date("2028-01-01T00:00:00Z");

describe("Terena native electorate consumption", () => {
  it("keeps Terena out of the US campaign engine while preserving existing presidential routes", () => {
    expect(usesLegacyPresidentialCampaign({ countryId: "TER", electionType: "president" })).toBe(
      false
    );
    expect(usesLegacyPresidentialCampaign({ countryId: "US", electionType: "president" })).toBe(
      true
    );
    expect(usesLegacyPresidentialCampaign({ countryId: "RU", electionType: "president" })).toBe(
      false
    );
    expect(usesLegacyPresidentialCampaign({ countryId: "BR", electionType: "president" })).toBe(
      false
    );
  });
  it("uses existing census marginals for every region without inventing sensitive dimensions", () => {
    const model = getCountryCalendarLayer1Model("TER", 2028)!;
    expect(Object.keys(model.census)).toHaveLength(21);
    expect(model.dims).toEqual(["age", "education", "income", "urbanization"]);
    for (const [id, census] of Object.entries(model.census)) {
      for (const dim of model.dims) {
        expect(census[dim]).toEqual(
          terenaCensus2028[id][dim as keyof (typeof terenaCensus2028)[string]]
        );
        expect(Object.values(census[dim]).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 8);
        for (const key of Object.keys(census[dim])) {
          expect(model.positions[dim][key].economicLean).toBeGreaterThanOrEqual(-5);
          expect(model.positions[dim][key].economicLean).toBeLessThanOrEqual(5);
          expect(model.turnoutRates[dim][key]).toBeGreaterThan(0);
          expect(model.turnoutRates[dim][key]).toBeLessThanOrEqual(100);
        }
      }
      expect(getCountrySubstrateForYear("TER", id, 2028)?.marginals).toEqual(census);
    }
  });

  it("does not back-project fictional data into historical worlds or change shipping models", () => {
    expect(getTerModelForYear(2027)).toBeNull();
    expect(getTerModelForYear(Number.NaN)).toBeNull();
    expect(getCountrySubstrateForYear("TER", "P01", 2027)).toBeNull();
    expect(getCountryCalendarLayer1Model("IE", 2028)).toBeNull();
    expect(getCountrySubstrateForYear("IE", "DUB", 2027)).toBeDefined();
    expect(getCountrySubstrateForYear("TER", "missing", 2028)).toBeNull();
    expect(getCountrySubstrateForYear("TER", "P01", 2034)).toEqual(
      getCountrySubstrateForYear("TER", "P01", 2028)
    );
  });

  it("feeds all regional census cells into the existing native national electorate", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    memory.seed("gameState", [
      { _id: "current", preset: "2028-default", currentTurn: 0, isActive: false },
    ]);
    memory.seed("states", terenaOpeningRegions());
    memory.seed(
      "regionDemographics",
      terenaPopulationRows(now).map((row) => row.demographics)
    );
    await seedTerenaElectorate(db as unknown as Db, now);
    const rows = await stateDemographicsCollection(db).find({ countryId: "TER" }).toArray();
    const states = await statesCollection(db).find({ countryId: "TER" }).toArray();
    const eligible = states.reduce((n, row) => n + (row.votingEligiblePopulation ?? 0), 0);
    expect(eligible).toBeGreaterThan(46_459_241);
    expect(eligible).toBeLessThan(72_000_000);
    const substrate = buildNationalSubstrate({
      countryId: "TER",
      nationalDemographics: { _id: "TER", countryId: "TER", categoryWeights: {}, lastUpdated: now },
      stateMap: new Map(states.map((row) => [row._id, row])),
      demographicsMap: new Map(rows.map((row) => [row._id, row])),
      turnoutByState: new Map(),
      election: { countryId: "TER", state: "TER", electionType: "president" } as Election,
      currentTurn: 38,
      preset: "2028-default",
      year: 2028,
      startingYear: 2028,
      enriched: [],
      partyGroupFavorabilityByKey: new Map(),
    });
    expect(states.reduce((n, row) => n + row.population, 0)).toBe(72_000_000);
    expect(substrate.totalPool).toBeGreaterThan(0);
    expect(substrate.electorate.length).toBeGreaterThan(21);
    expect(substrate.electorate.reduce((n, row) => n + row.populationPct, 0)).toBeCloseTo(100, 6);
    const missing = new Map(rows.map((row) => [row._id, row]));
    missing.delete("P01");
    expect(() =>
      buildNationalSubstrate({
        countryId: "TER",
        nationalDemographics: {
          _id: "TER",
          countryId: "TER",
          categoryWeights: {},
          lastUpdated: now,
        },
        stateMap: new Map(states.map((row) => [row._id, row])),
        demographicsMap: missing,
        turnoutByState: new Map(),
        election: { countryId: "TER", state: "TER", electionType: "president" } as Election,
        currentTurn: 38,
        preset: "2028-default",
        year: 2028,
        startingYear: 2028,
        enriched: [],
        partyGroupFavorabilityByKey: new Map(),
      })
    ).toThrow(/No census electorate/);
  });

  it("preserves live changes and defaults on replay and rolls back a failed seed", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    memory.seed("gameState", [
      { _id: "current", preset: "2028-default", currentTurn: 0, isActive: false },
    ]);
    memory.seed("states", terenaOpeningRegions());
    memory.seed(
      "regionDemographics",
      terenaPopulationRows(now).map((row) => row.demographics)
    );
    const handle = db as unknown as Db;
    await expect(
      withSessionDb(handle, async (tx) => {
        await seedTerenaElectorate(tx, now);
        throw new Error("deliberate electorate seed rollback");
      })
    ).rejects.toThrow(/deliberate electorate/);
    expect(await db.collection("stateDemographics").countDocuments()).toBe(0);
    expect(await db.collection("demographicDefaults").countDocuments()).toBe(0);
    await seedTerenaElectorate(handle, now);
    await stateDemographicsCollection(db).updateOne(
      { _id: "P01" },
      { $set: { cachedEconomicLean: 2 } }
    );
    await statesCollection(db).updateOne(
      { _id: "P01" },
      { $set: { votingEligiblePopulation: 123 } }
    );
    await seedTerenaElectorate(handle, now);
    expect((await statesCollection(db).findOne({ _id: "P01" }))?.votingEligiblePopulation).toBe(
      123
    );
    expect(await db.collection("stateDemographics").countDocuments()).toBe(21);
    expect(
      (await stateDemographicsCollection(db).findOne({ _id: "P01" }))?.cachedEconomicLean
    ).toBe(2);
    expect(await db.collection("demographicDefaults").countDocuments()).toBe(21);
    await gameStateCollection(db).updateOne({ _id: "current" }, { $set: { isActive: true } });
    await expect(seedTerenaElectorate(handle, now)).rejects.toThrow(/opening 2028 draft/);
  });
});
