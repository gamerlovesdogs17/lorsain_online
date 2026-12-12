import { describe, expect, it } from "vitest";
import {
  ABSOLUTE_MAJORITY,
  ASSEMBLY_AUTHORIZED_SEATS,
  CONSTITUTIONAL_OVERRIDE_THRESHOLD,
  billPassed,
  thresholdVotes,
} from "./thresholds";

describe("constitutional thresholds", () => {
  it("locks authorized membership and absolute majority from canon", () => {
    expect(ASSEMBLY_AUTHORIZED_SEATS).toBe(420);
    expect(ABSOLUTE_MAJORITY).toBe(211);
  });

  it("uses 280 for two-thirds override  -  not 317", () => {
    expect(CONSTITUTIONAL_OVERRIDE_THRESHOLD).toBe(280);
    expect(thresholdVotes("constitutional_override")).toBe(280);
    // Previous incorrect placeholder
    expect(Math.ceil(ABSOLUTE_MAJORITY * 1.5)).toBe(317);
    expect(CONSTITUTIONAL_OVERRIDE_THRESHOLD).not.toBe(317);
  });

  it("requires yes > no as well as meeting the threshold", () => {
    expect(billPassed(280, 140, "constitutional_override")).toBe(true);
    expect(billPassed(279, 100, "constitutional_override")).toBe(false);
    expect(billPassed(211, 200, "absolute_majority")).toBe(true);
    expect(billPassed(211, 211, "absolute_majority")).toBe(false);
  });
});
