import { describe, expect, it } from "vitest";
import { initializeEmployment } from "@/lib/labour/rules/employment";
import snapshot from "../data/terena_provisional_economy_2028.json";
import assumptions from "../data/terena_corporate_opening_2028.json";
import { allocateTerenaOpeningJobs, terenaCorporateOpening } from "./corporateOpening";

describe("Terena native corporate opening", () => {
  it("reconciles candidate funding, jobs and independent leader identities", () => {
    const plan = terenaCorporateOpening(snapshot, assumptions);
    expect(plan.reduce((sum, row) => sum + row.capitalTrn, 0)).toBe(2_280_000_000);
    expect(plan.reduce((sum, row) => sum + row.employees, 0)).toBe(12_250);
    expect(new Set(plan.map((row) => row.leader.name)).size).toBe(9);
  });
  it("rejects a missing or duplicated executive and unsupported operating lane", () => {
    expect(() =>
      terenaCorporateOpening(snapshot, { ...assumptions, leaders: assumptions.leaders.slice(1) })
    ).toThrow();
    expect(() =>
      terenaCorporateOpening(snapshot, {
        ...assumptions,
        leaders: [...assumptions.leaders, assumptions.leaders[0]],
      })
    ).toThrow();
    const bad = structuredClone(snapshot);
    bad.corporateCandidates[0].sector = "not-a-native-sector";
    expect(() => terenaCorporateOpening(bad, assumptions)).toThrow();
  });
  it("moves the explicit jobs out of the background without changing unemployment", () => {
    let jobs = 0,
      employed = 0,
      unemployed = 0;
    for (const region of snapshot.provinces) {
      const count = snapshot.corporateCandidates
        .filter((row) => row.provinceId === region.id)
        .reduce((sum, row) => sum + row.employees, 0);
      const before = initializeEmployment(
        region.laborForce,
        (100 * region.unemployed) / region.laborForce,
        undefined,
        0
      );
      const after = allocateTerenaOpeningJobs(before, count);
      expect(after.backgroundEmployed + after.corporateEmployed).toBeCloseTo(
        before.backgroundEmployed,
        6
      );
      expect(after.laborForce).toBe(before.laborForce);
      jobs += after.corporateEmployed;
      employed += after.backgroundEmployed + after.corporateEmployed;
      unemployed += after.laborForce - after.backgroundEmployed - after.corporateEmployed;
      if (count) expect(() => allocateTerenaOpeningJobs(after, count)).toThrow();
    }
    expect(jobs).toBe(12_250);
    expect(employed).toBeCloseTo(31_715_374, 6);
    expect(unemployed).toBeCloseTo(2_664_454, 6);
  });
  it("refuses played stocks and impossible workforce claims", () => {
    const state = initializeEmployment(100, 10, undefined, 0);
    for (const count of [-1, 91, 1.5])
      expect(() => allocateTerenaOpeningJobs(state, count)).toThrow();
    expect(() => allocateTerenaOpeningJobs({ ...state, lastTurn: 2 }, 1)).toThrow();
  });
});
