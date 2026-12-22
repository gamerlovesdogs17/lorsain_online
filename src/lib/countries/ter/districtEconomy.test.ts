import { describe, expect, it } from "vitest";
import {
  buildDistrictEconomy,
  buildTerenaDistrictEconomy,
  TER_DISTRICT_ECONOMY,
} from "./districtEconomy";
import geography from "./data/terena_geography.json";
import regionalEconomy from "./data/terena_economy_2028.json";
import provisionalEconomy from "./data/terena_provisional_economy_2028.json";

describe("Terena district economy estimates", () => {
  it("covers every district with clearly identified estimates and reconciles output to national and regional totals", () => {
    expect(Object.keys(TER_DISTRICT_ECONOMY.districts)).toHaveLength(48);
    expect(
      Object.values(TER_DISTRICT_ECONOMY.districts).every((row) => row.status === "estimate")
    ).toBe(true);
    expect(TER_DISTRICT_ECONOMY.reconciles).toBe(true);
    expect(TER_DISTRICT_ECONOMY.nationalOutputTrn).toBe(provisionalEconomy.national.gdpTrnPerYear);
    const districtTotal = Object.values(TER_DISTRICT_ECONOMY.districts).reduce(
      (sum, row) => sum + (row.outputTrn ?? 0),
      0
    );
    expect(districtTotal).toBeCloseTo(provisionalEconomy.national.gdpTrnPerYear, 0);
    for (const province of provisionalEconomy.provinces) {
      let allocated = 0;
      for (const district of Object.values(TER_DISTRICT_ECONOMY.districts)) {
        for (const part of district.provinces) {
          if (part.provinceId === province.id && part.estimatedOutputTrn != null) {
            allocated += part.estimatedOutputTrn;
          }
        }
      }
      expect(allocated).toBeCloseTo(province.gdpTrnPerYear, 0);
    }
  });

  it("splits multi-region districts across their regions and blends regional indices", () => {
    const multi = geography.constituencies.find(
      (row) => row.province_population_shares.length > 1
    )!;
    const estimate = TER_DISTRICT_ECONOMY.districts[multi.id];
    expect(estimate.provinces).toHaveLength(multi.province_population_shares.length);
    expect(estimate.outputTrn).toBeGreaterThan(0);
    for (const share of multi.province_population_shares) {
      const part = estimate.provinces.find((row) => row.provinceId === share.province_id)!;
      expect(part.populationShare).toBe(share.share);
      const regional = regionalEconomy.provinces.find(
        (row) => row.province_id === share.province_id
      )!;
      expect(estimate.conditionsIndex!).toBeGreaterThanOrEqual(
        Math.min(...regionalEconomy.provinces.map((row) => row.conditions_index)) - 1e-9
      );
      expect(estimate.conditionsIndex!).toBeLessThanOrEqual(
        Math.max(...regionalEconomy.provinces.map((row) => row.conditions_index)) + 1e-9
      );
      expect(regional).toBeTruthy();
    }
    expect(
      estimate.provinces.reduce((sum, row) => sum + (row.estimatedOutputTrn ?? 0), 0)
    ).toBeCloseTo(estimate.outputTrn!, 6);
  });

  it("uses live regional output and conditions while keeping district allocations reconciled", () => {
    const liveOutput = Object.fromEntries(
      provisionalEconomy.provinces.map((province) => [
        province.id,
        province.id === "P09" ? province.gdpTrnPerYear * 1.1 : province.gdpTrnPerYear,
      ])
    );
    const liveConditions = Object.fromEntries(
      provisionalEconomy.provinces.map((province) => [
        province.id,
        province.id === "P09" ? 82 : 104,
      ])
    );
    const live = buildTerenaDistrictEconomy({
      regionalOutput: liveOutput,
      regionalConditions: liveConditions,
    });
    expect(live.live).toBe(true);
    expect(live.reconciles).toBe(true);
    expect(live.nationalOutputTrn).toBeCloseTo(
      Object.values(liveOutput).reduce((sum, value) => sum + value, 0),
      3
    );
    const districtTotal = Object.values(live.districts).reduce(
      (sum, row) => sum + (row.outputTrn ?? 0),
      0
    );
    expect(districtTotal).toBeCloseTo(live.nationalOutputTrn, 0);
    const p09Allocated = Object.values(live.districts).reduce((sum, row) => {
      const part = row.provinces.find((item) => item.provinceId === "P09");
      return sum + (part?.estimatedOutputTrn ?? 0);
    }, 0);
    expect(p09Allocated).toBeCloseTo(liveOutput.P09, 0);
    for (const district of Object.values(live.districts)) {
      expect(district.conditionsIndex).not.toBeNull();
      expect(district.conditionsIndex!).toBeGreaterThanOrEqual(82 - 1e-9);
      expect(district.conditionsIndex!).toBeLessThanOrEqual(104 + 1e-9);
    }
  });

  it("allocates output by claimed district population even when regional indices are missing", () => {
    const result = buildDistrictEconomy({
      provinces: [
        { id: "A", population: 100 },
        { id: "B", population: 100 },
      ],
      districts: [
        {
          id: "D1",
          population: 100,
          provinceShares: [
            { provinceId: "A", share: 0.5 },
            { provinceId: "B", share: 0.5 },
          ],
        },
        { id: "D2", population: 100, provinceShares: [{ provinceId: "A", share: 1 }] },
      ],
      regionalIndices: { A: { conditions: 90 }, B: { conditions: 110 } },
      regionalOutput: { A: 300, B: 100 },
    });
    expect(result.districts.D1.outputTrn).toBe(200);
    expect(result.districts.D2.outputTrn).toBe(200);
    expect(result.districts.D1.conditionsIndex).toBe(100);
    expect(result.districts.D2.employmentIndex).toBeNull();
    expect(result.reconciles).toBe(true);
  });

  it("uses direct district records when available and reports unavailable districts", () => {
    const result = buildDistrictEconomy({
      provinces: [{ id: "A", population: 100 }],
      districts: [
        { id: "D1", population: 50, provinceShares: [{ provinceId: "A", share: 1 }] },
        { id: "D2", population: 50, provinceShares: [{ provinceId: "B", share: 1 }] },
      ],
      regionalIndices: { A: { conditions: 95, employment: 97, housing: 93 } },
      regionalOutput: { A: 500 },
      direct: { D1: { outputTrn: 250, conditionsIndex: 101 } },
    });
    expect(result.districts.D1.status).toBe("direct");
    expect(result.districts.D1.outputTrn).toBe(250);
    expect(result.districts.D1.conditionsIndex).toBe(101);
    expect(result.districts.D2.status).toBe("unavailable");
    expect(result.districts.D2.outputTrn).toBeNull();
    expect(result.districts.D2.unavailableReason).toMatch(/No regional economy reference/);
  });
});
