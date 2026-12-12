import { describe, expect, it } from "vitest";
import { supportFromVoterBlocs } from "./voter-blocs-electorate";

const PARTIES = [
  "PARTY_LAB",
  "PARTY_NU",
  "PARTY_CR",
  "PARTY_GRN",
  "PARTY_RL",
  "PARTY_PM",
  "PARTY_IND",
] as const;

describe("voter-bloc preference generation", () => {
  it("gives every party nonzero support on C001 across seeds", () => {
    const candidates = PARTIES.map((partyId, i) => ({
      id: `cand-${partyId}`,
      partyId,
      positions: {
        ISS_LABOR: partyId === "PARTY_LAB" ? 0.7 : partyId === "PARTY_NU" ? -0.4 : 0,
        ISS_HOUSING: partyId === "PARTY_GRN" || partyId === "PARTY_LAB" ? 0.5 : -0.1,
      },
      incumbent: i === 0,
    }));

    const shares: Record<string, number[]> = {};
    for (const seed of [1, 2, 3, 7, 11]) {
      const support = supportFromVoterBlocs({
        constituencyId: "C001",
        candidates,
        seed,
        nationalSalience: { ISS_LABOR: 0.7, ISS_HOUSING: 0.6, ISS_WELFARE: 0.55 },
      });
      expect(support).not.toBeNull();
      for (const c of candidates) {
        const v = support![c.id]!;
        expect(v).toBeGreaterThan(0.01);
        (shares[c.id] ??= []).push(v);
      }
      const lab = support!["cand-PARTY_LAB"]!;
      const nu = support!["cand-PARTY_NU"]!;
      // Industrial C001: Labour should outpace National Union on average
      expect(lab + nu).toBeGreaterThan(0.25);
    }

    // Seeds differ but stay in a plausible band
    for (const vals of Object.values(shares)) {
      const min = Math.min(...vals);
      const max = Math.max(...vals);
      expect(max - min).toBeLessThan(0.08);
    }
  });
});
