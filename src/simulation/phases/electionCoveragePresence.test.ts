import { beforeEach, describe, expect, it, vi } from "vitest";
import { getElectionResolutionAndGovernmentPhases } from "./registry/electionResolutionAndGovernment";
import { COUNTRY_ELECTION_PHASES } from "@/lib/turn/countryPhases";
import { selectCountryElectionEntries } from "@/lib/turn/countryElectionPhase";

const mocks = vi.hoisted(() => ({
  countries: vi.fn(),
  perpetual: vi.fn().mockResolvedValue(undefined),
  countryEntries: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/country/countryTier", () => ({ getFullSimulationCountryIds: mocks.countries }));
vi.mock("@/lib/elections/scheduling", async (original) => ({
  ...(await original<typeof import("@/lib/elections/scheduling")>()),
  ensurePerpetualElections: mocks.perpetual,
}));
vi.mock("@/lib/turn/countryElectionPhase", async (original) => ({
  ...(await original<typeof import("@/lib/turn/countryElectionPhase")>()),
  runCountryElectionEntries: mocks.countryEntries,
}));

describe("native election coverage follows country presence", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    { countries: ["TER"], founding: false, expected: 0 },
    { countries: ["US", "UK"], founding: false, expected: 1 },
    { countries: ["US", "UK"], founding: true, expected: 0 },
    { countries: [], founding: false, expected: 0 },
  ])(
    "preserves native coverage for $countries, founding=$founding",
    async ({ countries, founding, expected }) => {
      mocks.countries.mockResolvedValue(countries);
      const phase = getElectionResolutionAndGovernmentPhases().find(
        (row) => row.key === "electionCoverageAndSuccession"
      )!;
      const now = new Date("2028-01-08T00:00:00Z");
      const runtime = {
        markPhaseSkipped: vi.fn(),
        runPhase: vi.fn(async (name: string, work: () => Promise<unknown>) => {
          if (name === "perpetualElections" || name === "countryElections") return work();
          return undefined;
        }),
      };
      await phase.execute(
        {
          db: {},
          gameNow: now,
          newTurn: 2,
          gameState: { preIteration: { active: founding } },
          phaseResults: {},
        } as never,
        runtime as never
      );
      expect(mocks.perpetual).toHaveBeenCalledTimes(expected);
      expect(mocks.countries).toHaveBeenCalledTimes(founding ? 0 : 1);
      if (expected) expect(mocks.perpetual).toHaveBeenCalledWith(now, 2);
      expect(mocks.countryEntries).toHaveBeenCalledTimes(founding ? 0 : 1);
      if (!founding) {
        expect(mocks.countryEntries.mock.calls[0][0]).toEqual(
          selectCountryElectionEntries(COUNTRY_ELECTION_PHASES, new Set(countries))
        );
      }
    }
  );
});
