import { describe, expect, it } from "vitest";
import {
  nationalPartyClimateFromBlocs,
  supportFromVoterBlocs,
} from "./voter-blocs-electorate";
import { allCanonicalPartyPlatforms } from "@lorsain/content/party-platforms";
import { listVoterBlocConstituencyIds } from "@lorsain/content/voter-blocs";

describe("Phase 5C electorate ↔ polling integration (helpers)", () => {
  it("produces imperfect but directional national polling climate from platforms", () => {
    const base = allCanonicalPartyPlatforms();
    const sample = listVoterBlocConstituencyIds().filter((_, i) => i % 3 === 0);
    const a = nationalPartyClimateFromBlocs({
      partyPlatforms: base,
      seed: 11,
      constituencyIds: sample,
    });
    const b = nationalPartyClimateFromBlocs({
      partyPlatforms: {
        ...base,
        PARTY_GRN: {
          ...base.PARTY_GRN!,
          ISS_CLIMATE: 1,
          ISS_WELFARE: 0.85,
        },
      },
      climate: { nationalSalience: { ISS_CLIMATE: 0.95, ISS_WELFARE: 0.7 } },
      seed: 11,
      constituencyIds: sample,
    });
    expect(Object.values(a).reduce((s, v) => s + v, 0)).toBeCloseTo(1, 5);
    expect(Object.values(b).reduce((s, v) => s + v, 0)).toBeCloseTo(1, 5);
    // Climate responds (not identical) while remaining multi-party
    const drift = Object.keys(a).reduce((s, k) => s + Math.abs((a[k] ?? 0) - (b[k] ?? 0)), 0);
    expect(drift).toBeGreaterThan(0.001);
    expect(b.PARTY_LAB!).toBeGreaterThan(0.05);
    expect(b.PARTY_NU!).toBeGreaterThan(0.05);
  });

  it("shows regional variation across constituencies for the same field", () => {
    const platforms = allCanonicalPartyPlatforms();
    const candidates = [
      {
        id: "lab",
        partyId: "PARTY_LAB",
        positions: platforms.PARTY_LAB,
        partyPlatform: platforms.PARTY_LAB,
      },
      {
        id: "nu",
        partyId: "PARTY_NU",
        positions: platforms.PARTY_NU,
        partyPlatform: platforms.PARTY_NU,
      },
    ];
    const ids = listVoterBlocConstituencyIds().slice(0, 8);
    const labShares = ids.map(
      (cid) => supportFromVoterBlocs({ constituencyId: cid, candidates, seed: 4 })!.lab,
    );
    const spread = Math.max(...labShares) - Math.min(...labShares);
    expect(spread).toBeGreaterThan(0.02);
  });

  it("competitive multi-party elections remain contested", () => {
    const platforms = allCanonicalPartyPlatforms();
    const candidates = ["PARTY_LAB", "PARTY_NU", "PARTY_CR", "PARTY_GRN", "PARTY_PM"].map(
      (partyId) => ({
        id: partyId,
        partyId,
        positions: platforms[partyId],
        partyPlatform: platforms[partyId],
      }),
    );
    const support = supportFromVoterBlocs({
      constituencyId: "C001",
      candidates,
      seed: 9,
    })!;
    const sorted = Object.values(support).sort((a, b) => b - a);
    expect(sorted[0]!).toBeLessThan(0.7);
    expect(sorted[1]!).toBeGreaterThan(0.08);
  });
});
