import { describe, expect, it } from "vitest";
import geography from "../data/terena_geography.json";
import { terenaRegionalOrganizations } from "./regionalOrganizations";
import { applyOrganizationBuild } from "@/lib/parties/rules/organizationBucket";

async function plan() {
  const { default: election } = await import("../data/terena_election_assembly_2026.json");
  return terenaRegionalOrganizations({
    provinceIds: geography.provinces.map((row) => row.id),
    districts: geography.constituencies,
    elections: election.constituencies,
    partyIds: {
      PARTY_LAB: "1",
      PARTY_NU: "2",
      PARTY_CR: "3",
      PARTY_GRN: "4",
      PARTY_RL: "5",
      PARTY_PM: "6",
    },
  });
}

describe("Terena regional political organization", () => {
  it("projects all certified first preferences without losing cross-province votes", async () => {
    const rows = await plan();
    expect(rows).toHaveLength(21);
    expect(rows.flatMap((row) => row.parties)).toHaveLength(126);
    expect(rows.reduce((sum, row) => sum + row.validVotes, 0)).toBeCloseTo(34_766_322, 4);
    for (const row of rows) {
      expect(
        row.parties.reduce((sum, party) => sum + party.registration, 0) +
          row.independent +
          row.unregistered
      ).toBeCloseTo(100, 8);
      expect(
        row.parties.reduce((sum, party) => sum + party.organization, 0) +
          row.unaffiliatedOrganization
      ).toBeCloseTo(100, 8);
      expect(new Set(row.parties.map((party) => party.registration)).size).toBeGreaterThan(1);
    }
    expect(new Set(rows.map((row) => row.parties[0].registration)).size).toBeGreaterThan(1);
  });

  it("uses native durable organization units for ordinary Build Org actions", async () => {
    const region = (await plan())[0];
    const before = region.parties.map((row) => ({
      id: row.id,
      organization: row.organization,
      organizationUnits: row.organizationUnits,
    }));
    const built = applyOrganizationBuild(before, before[0].id, 2);
    expect(built.rows[0].organizationUnits).toBeGreaterThan(before[0].organizationUnits);
    expect(built.rows[0].organization).toBeGreaterThan(before[0].organization);
  });

  it("refuses broken constituency evidence rather than substituting national equal strengths", () => {
    expect(() =>
      terenaRegionalOrganizations({
        provinceIds: ["P01"],
        partyIds: { PARTY_LAB: "1" },
        districts: [{ id: "C1", province_population_shares: [{ province_id: "P01", share: 1 }] }],
        elections: [
          {
            constituency_id: "C1",
            total_valid: "11",
            candidates: [{ id: "N1", party_id: "PARTY_LAB" }],
            ballots: [{ rankings: ["N1"], weight: "10" }],
          },
        ],
      })
    ).toThrow("valid votes");
  });
});
