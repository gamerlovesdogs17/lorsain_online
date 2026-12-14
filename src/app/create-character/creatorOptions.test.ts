import { describe, expect, it } from "vitest";
import { regionNounFor } from "./creatorOptions";

describe("country labels in native character creation", () => {
  it("uses province for Terena in both country-id casings", () => {
    expect(regionNounFor("ter")).toBe("province");
    expect(regionNounFor("TER")).toBe("province");
  });
  it("retains configured native labels and a safe unknown-country fallback", () => {
    expect(regionNounFor("US")).toBe("state");
    expect(regionNounFor("JP")).toBe("region");
    expect(regionNounFor("unknown")).toBe("state");
    expect(regionNounFor("toString")).toBe("state");
  });
});
