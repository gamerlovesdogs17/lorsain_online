import { describe, expect, it } from "vitest";
import type { Election } from "@/lib/db/types/election";
import { supportsNativeRankedBallots } from "./rankedElection";
import { buildTerenaPresidentialMandate } from "@/lib/countries/ter/rules/presidentialElection";

describe("native ranked ballot admission", () => {
  it("retains authored Irish Dail and local council ballots", () => {
    expect(supportsNativeRankedBallots({ countryId: "IE", electionType: "dail" } as Election)).toBe(
      true
    );
    expect(
      supportsNativeRankedBallots({ countryId: "IE", electionType: "localCouncil" } as Election)
    ).toBe(true);
    expect(
      supportsNativeRankedBallots({ countryId: "US", electionType: "president" } as Election)
    ).toBe(false);
    expect(supportsNativeRankedBallots(null)).toBe(false);
  });
  it("requires a complete canonical single-seat regular Terena binding", () => {
    const race = {
      countryId: "TER",
      electionType: "president",
      state: "TER",
      totalSeats: 1,
      cycle: 1,
      terenaPresidentialMandate: buildTerenaPresidentialMandate("2028-10-14"),
    } as Election;
    expect(supportsNativeRankedBallots(race)).toBe(true);
    for (const overrides of [
      { totalSeats: 2 },
      { state: "P01" },
      { cycle: 0 },
      { cycle: NaN },
      { electionType: "special_president" },
      { terenaPresidentialMandate: undefined },
      {
        terenaPresidentialMandate: {
          ...race.terenaPresidentialMandate!,
          assumptionDate: "2028-10-14",
        },
      },
    ])
      expect(supportsNativeRankedBallots({ ...race, ...overrides })).toBe(false);
  });
});
