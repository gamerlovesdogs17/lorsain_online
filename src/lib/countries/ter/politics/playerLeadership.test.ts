import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import type { Db } from "mongodb";
import type { CountryId } from "@/lib/constants/countries";
import {
  evaluateTerenaPlayerChairParticipation,
  terenaCanonicalPartyId,
  terenaPlayerChairApplies,
} from "./playerLeadership";
import { terenaNppVoterCountries } from "./terenaElectionScope";

describe("Terena player leadership participation", () => {
  it("applies party rules only to Terena chair contests", () => {
    expect(terenaPlayerChairApplies({ countryId: "TER", position: "chair" })).toBe(true);
    expect(terenaPlayerChairApplies({ countryId: "TER", position: "viceChair" })).toBe(false);
    expect(terenaPlayerChairApplies({ countryId: "US", position: "chair" })).toBe(false);
  });

  it("resolves canonical party ids and scopes NPP voters to Terena", () => {
    expect(terenaCanonicalPartyId({ name: "Labour Party" })).toBe("PARTY_LAB");
    expect(terenaCanonicalPartyId({ name: "Unknown Party" })).toBeNull();
    expect(terenaNppVoterCountries([{ countryId: "US" }, { countryId: "TER" }])).toEqual(["TER"]);
    expect(terenaNppVoterCountries([{ countryId: "US" }])).toEqual([]);
  });

  it("evaluates member ballots for Labour and fails closed for unknown parties", async () => {
    const db = {} as Db;
    const labour = await evaluateTerenaPlayerChairParticipation(
      db,
      { name: "Labour Party", countryId: "TER", sequentialId: 1 },
      {
        _id: new ObjectId(),
        party: "1",
        countryId: "TER" as CountryId,
        homeState: "Valen",
        currentOffice: null,
      }
    );
    expect(labour).toMatchObject({
      applicable: true,
      canonicalPartyId: "PARTY_LAB",
      canVote: true,
      canRun: true,
      voteWeight: 1,
    });

    const unknown = await evaluateTerenaPlayerChairParticipation(
      db,
      { name: "Unregistered Group", countryId: "TER", sequentialId: 9 },
      {
        _id: new ObjectId(),
        party: "9",
        countryId: "TER" as CountryId,
        homeState: "Valen",
        currentOffice: null,
      }
    );
    expect(unknown).toMatchObject({
      applicable: true,
      canVote: false,
      canRun: false,
      voteWeight: 0,
    });
  });
});
