import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { countPrStv, type RankedBallot } from "@/lib/elections/rules/prStv";
import {
  mergeTerenaAssemblyCountBallots,
  TERENA_HUMAN_ASSEMBLY_BALLOT_WEIGHT,
  terenaAssemblyResidencyGap,
  terenaAssemblyVotingWindow,
  validateTerenaRankedBallotPreferences,
} from "./humanAssemblyBallotRules";

const election = {
  countryId: "TER",
  electionType: "terAssembly",
  status: "active",
  startTurn: 10,
  endTurn: 20,
};

describe("Terena human Assembly ballot rules", () => {
  it("opens voting only for active Terena Assembly contests inside the turn window", () => {
    expect(terenaAssemblyVotingWindow(election, 10)).toEqual({ open: true });
    expect(terenaAssemblyVotingWindow(election, 19)).toEqual({ open: true });
    expect(terenaAssemblyVotingWindow(election, 9)).toMatchObject({ open: false });
    expect(terenaAssemblyVotingWindow(election, 20)).toMatchObject({ open: false });
    expect(terenaAssemblyVotingWindow({ ...election, status: "upcoming" }, 12)).toMatchObject({
      open: false,
    });
    expect(terenaAssemblyVotingWindow({ ...election, status: "completed" }, 12)).toMatchObject({
      open: false,
    });
    expect(terenaAssemblyVotingWindow({ ...election, status: "cancelled" }, 12)).toMatchObject({
      open: false,
    });
    expect(
      terenaAssemblyVotingWindow({ ...election, electionType: "president" }, 12)
    ).toMatchObject({ open: false });
    expect(terenaAssemblyVotingWindow({ ...election, countryId: "US" }, 12)).toMatchObject({
      open: false,
    });
    expect(
      terenaAssemblyVotingWindow(
        { countryId: "TER", electionType: "special_terAssembly", status: "active" },
        12
      )
    ).toEqual({ open: true });
  });

  it("requires Terenan residency in a province represented by the district", () => {
    expect(
      terenaAssemblyResidencyGap({
        countryId: "TER",
        homeState: "P12",
        districtProvinceIds: ["P12", "P18"],
      })
    ).toBeNull();
    expect(
      terenaAssemblyResidencyGap({
        countryId: "TER",
        homeState: "P01",
        districtProvinceIds: ["P12", "P18"],
      })
    ).toMatch(/do not live/i);
    expect(
      terenaAssemblyResidencyGap({
        countryId: "US",
        homeState: "P12",
        districtProvinceIds: ["P12", "P18"],
      })
    ).toMatch(/Terenan residents/i);
    expect(
      terenaAssemblyResidencyGap({
        countryId: "TER",
        homeState: null,
        districtProvinceIds: ["P12", "P18"],
      })
    ).toMatch(/do not live/i);
  });

  it("validates ranked choices against the active candidate field", () => {
    const a = new ObjectId().toHexString();
    const b = new ObjectId().toHexString();
    const outside = new ObjectId().toHexString();
    expect(validateTerenaRankedBallotPreferences([a.toUpperCase(), b], [a, b])).toEqual({
      ok: true,
      preferences: [a, b],
    });
    expect(validateTerenaRankedBallotPreferences([], [a, b])).toMatchObject({ ok: false });
    expect(validateTerenaRankedBallotPreferences([a, a], [a, b])).toMatchObject({
      ok: false,
    });
    expect(validateTerenaRankedBallotPreferences([a, outside], [a, b])).toMatchObject({
      ok: false,
    });
    expect(validateTerenaRankedBallotPreferences(["not-an-id"], [a, b])).toMatchObject({
      ok: false,
    });
    expect(
      validateTerenaRankedBallotPreferences([a, 7 as unknown as string], [a, b])
    ).toMatchObject({ ok: false });
  });

  it("merges human ballots at weight 1 with resident ballots without mutating inputs", () => {
    const a = new ObjectId().toHexString();
    const b = new ObjectId().toHexString();
    const c = new ObjectId().toHexString();
    const withdrawn = new ObjectId().toHexString();
    const resident: RankedBallot[] = [{ preferences: [a, b, c], weight: 40 }];
    const stored = [{ preferences: [b, a] }, { preferences: [c] }, { preferences: [withdrawn] }];
    const snapshot = JSON.parse(JSON.stringify(stored));
    const merged = mergeTerenaAssemblyCountBallots(resident, stored, [a, b, c]);
    expect(merged.humanBallotsCounted).toBe(2);
    expect(merged.humanBallotsSkipped).toBe(1);
    expect(merged.ballots).toEqual(
      expect.arrayContaining([
        { preferences: [a, b, c], weight: 40 },
        { preferences: [b, a], weight: TERENA_HUMAN_ASSEMBLY_BALLOT_WEIGHT },
        { preferences: [c], weight: TERENA_HUMAN_ASSEMBLY_BALLOT_WEIGHT },
      ])
    );
    expect(merged.ballots).toHaveLength(3);
    expect(stored).toEqual(snapshot);
    const counted = countPrStv([a, b, c], 2, merged.ballots);
    expect(counted.totalBallots).toBe(42);
  });
});
