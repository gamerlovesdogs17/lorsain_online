import { describe, expect, it } from "vitest";
import {
  deriveBroadOrientations,
  orientationSign,
  positionsFromBroadPreset,
  ORIENTATION_COVERAGE_THRESHOLDS,
} from "./stance-registry";

describe("orientation direction map", () => {
  it("inverts ISS_EXEC on the institutional axis", () => {
    expect(orientationSign("ISS_EXEC", "institutional")).toBe(-1);
  });

  it("inverts ISS_POLICING on the social axis", () => {
    expect(orientationSign("ISS_POLICING", "social")).toBe(-1);
  });

  it("does not invent inversions for trade or provincial autonomy", () => {
    expect(orientationSign("ISS_TRADE", "economic")).toBe(1);
    expect(orientationSign("ISS_DECENT", "institutional")).toBe(1);
  });
});

describe("deriveBroadOrientations", () => {
  it("treats high presidential discretion as centralized, not reform", () => {
    const rows = deriveBroadOrientations({
      ISS_EXEC: 0.9,
      ISS_REFORM: -0.5,
      ISS_COURTS: -0.4,
      ISS_DECENT: -0.5,
    });
    const inst = rows.find((r) => r.id === "institutional")!;
    expect(inst.value).not.toBeNull();
    expect(inst.value!).toBeLessThan(0);
    expect(inst.label.toLowerCase()).toMatch(/central|conservative/);
  });

  it("does not treat missing values as neutral zero", () => {
    const rows = deriveBroadOrientations({ ISS_LABOR: 0.6 });
    const economic = rows.find((r) => r.id === "economic")!;
    expect(economic.coverage.set).toBe(1);
    expect(economic.provisional || economic.value == null).toBe(true);
  });

  it("marks incomplete platforms provisional when below threshold", () => {
    const rows = deriveBroadOrientations({
      ISS_LIBERTY: 0.5,
    });
    const social = rows.find((r) => r.id === "social")!;
    expect(social.coverage.set).toBe(1);
    expect(social.coverage.set < ORIENTATION_COVERAGE_THRESHOLDS.social.minSet).toBe(true);
    expect(social.provisional || social.label.includes("Not enough")).toBe(true);
  });

  it("establishes social when enough positions are set", () => {
    const rows = deriveBroadOrientations({
      ISS_LIBERTY: 0.4,
      ISS_IMMIGRATION: 0.3,
      ISS_POLICING: -0.2,
    });
    const social = rows.find((r) => r.id === "social")!;
    expect(social.provisional).toBe(false);
    expect(social.value).not.toBeNull();
  });
});

describe("positionsFromBroadPreset", () => {
  it("uses the same ISS_EXEC invert as orientation so presets cannot diverge", () => {
    const filled = positionsFromBroadPreset({ institutional: 0.6 });
    // Positive institutional target (reform) → negative stored ISS_EXEC (legislative checks)
    expect(filled.ISS_EXEC).toBeLessThan(0);
    const derived = deriveBroadOrientations(filled);
    const inst = derived.find((r) => r.id === "institutional")!;
    expect(inst.value).not.toBeNull();
    expect(inst.value!).toBeGreaterThan(0);
  });
});
