import { describe, expect, it } from "vitest";
import {
  livingWorldProcessingGaps,
  type LivingWorldProcessingFacts,
} from "./livingWorldProcessing";

const livingWorld: LivingWorldProcessingFacts = {
  database: "lorsain-2-dev-terena-processing-living-world-test",
  expectedTurn: 50,
  turn: 50,
  initialized: true,
  preset: "2028-default",
  countries: ["TER"],
  autonomyOff: true,
  politicalAutonomyOn: true,
  turnoverOn: true,
  partyRenewalOn: true,
  privateBankingOff: true,
  appropriationsOn: true,
  conservedHouseholds: true,
  regions: 21,
  population: 72_000_000,
  ministries: 12,
  assembly: 420,
  president: true,
  speaker: true,
  companies: 9,
  monetary: true,
  resources: 21,
  energy: 9,
  transport: 3,
  integrityEveryTurn: true,
};

describe("Living World processing qualification", () => {
  it("permits isolated turns with native turnover and party renewal enabled", () => {
    expect(livingWorldProcessingGaps(livingWorld)).toEqual([]);
  });

  it("refuses Internal Alpha names, non-isolated targets and incomplete flags", () => {
    expect(
      livingWorldProcessingGaps({
        ...livingWorld,
        database: "lorsain-2-dev-terena-processing-internal-alpha-test",
      })
    ).not.toEqual([]);
    expect(
      livingWorldProcessingGaps({ ...livingWorld, database: "lorsain-2-dev-terena-processing-lw" })
    ).not.toEqual([]);
    expect(livingWorldProcessingGaps({ ...livingWorld, turn: 51 })).not.toEqual([]);
    expect(livingWorldProcessingGaps({ ...livingWorld, turnoverOn: false })).not.toEqual([]);
    expect(livingWorldProcessingGaps({ ...livingWorld, partyRenewalOn: false })).not.toEqual([]);
    expect(livingWorldProcessingGaps({ ...livingWorld, autonomyOff: false })).not.toEqual([]);
    expect(livingWorldProcessingGaps({ ...livingWorld, politicalAutonomyOn: false })).not.toEqual(
      []
    );
    expect(livingWorldProcessingGaps({ ...livingWorld, privateBankingOff: false })).not.toEqual([]);
    expect(livingWorldProcessingGaps({ ...livingWorld, assembly: 419 })).not.toEqual([]);
    expect(livingWorldProcessingGaps({ ...livingWorld, companies: 10 })).toEqual([]);
  });
});
