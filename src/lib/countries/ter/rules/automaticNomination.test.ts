import { describe, expect, it } from "vitest";
import {
  orderTerenaCanonicalFigures,
  selectTerenaNpcNominationVoters,
  terenaCaucusEndorsementThreshold,
} from "./automaticNomination";

const figures = [
  { id: "NPC003", party_id: "PARTY_LAB", presidential_status: "possible" },
  { id: "NPC001", party_id: "PARTY_LAB", presidential_status: "frontrunner" },
  { id: "NPC002", party_id: "PARTY_LAB", presidential_status: "likely" },
  { id: "NPC010", party_id: "PARTY_NU", presidential_status: "frontrunner" },
];

describe("automatic nominated contest rules", () => {
  it("orders approved figures by canonical presidential status and id", () => {
    expect(orderTerenaCanonicalFigures(figures, "PARTY_LAB").map((row) => row.id)).toEqual([
      "NPC001",
      "NPC002",
      "NPC003",
    ]);
  });

  it("derives the National Union caucus threshold from the canonical rule pack", () => {
    expect(terenaCaucusEndorsementThreshold(110)).toBe(17);
    expect(terenaCaucusEndorsementThreshold(1)).toBe(1);
    expect(() => terenaCaucusEndorsementThreshold(0)).toThrow();
  });

  it("selects a bounded deterministic actual roll sample with delegates first", () => {
    const voters = Array.from({ length: 20 }, (_, i) => ({
      identity: `npp:${String(i).padStart(24, "0")}`,
      provinceId: "P01",
      memberWeight: 0.1,
      unionWeight: i < 4 ? 0.05 : 0,
      weight: 0.1,
      exactWeight: { numerator: "1", denominator: "10" },
    }));
    const selected = selectTerenaNpcNominationVoters(voters, 8);
    expect(selected).toHaveLength(8);
    expect(new Set(selected.map((row) => row.identity)).size).toBe(8);
    expect(selected.filter((row) => (row.unionWeight ?? 0) > 0)).toHaveLength(4);
    expect(selectTerenaNpcNominationVoters(voters, 8).map((row) => row.identity)).toEqual(
      selected.map((row) => row.identity)
    );
  });
});
