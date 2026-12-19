import { describe, expect, it } from "vitest";
import { loadCountryCandidateFiling } from "./candidateFiling";
import { TER_ELECTIONS } from "./ter/elections";
import { TER_CANDIDATE_FILING } from "./ter/elections/presidentialFiling";
import { recordTerenaNominationSupport } from "./ter/elections/nominationSupport";

describe("country candidate filing dispatch", () => {
  it("uses the country-owned presidential provider", async () => {
    expect(await loadCountryCandidateFiling({ countryId: "TER", electionType: "president" })).toBe(
      TER_CANDIDATE_FILING.president
    );
    expect(TER_ELECTIONS.candidateFiling).toBe(TER_CANDIDATE_FILING);
    expect(TER_ELECTIONS.candidateFiling?.president?.recordNominationSupport).toBe(
      recordTerenaNominationSupport
    );
  });

  it("preserves other election entry paths", async () => {
    for (const countryId of ["TER", "US", "UK"] as const) {
      expect(
        await loadCountryCandidateFiling({ countryId, electionType: "parliament" })
      ).toBeUndefined();
    }
    expect(
      await loadCountryCandidateFiling({ countryId: "US", electionType: "president" })
    ).toBeUndefined();
  });
});
