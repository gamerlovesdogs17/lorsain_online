import { describe, expect, it } from "vitest";
import { officialIntegrityCountry } from "./officialIntegrityCountry";

describe("legacy official country interpretation", () => {
  it("recognizes native US legislative rows without changing persisted records", () => {
    const row = { officeType: "house", state: "IL" };
    expect(officialIntegrityCountry(row)).toBe("US");
    expect(officialIntegrityCountry({ officeType: "senate", state: "CA" })).toBe("US");
    expect(row).not.toHaveProperty("countryId");
  });
  it("preserves explicit countries and rejects unscoped foreign or unknown records", () => {
    expect(officialIntegrityCountry({ countryId: "TER", officeType: "house", state: "P01" })).toBe(
      "TER"
    );
    for (const row of [
      { officeType: "commons", state: "IL" },
      { officeType: "house", state: "P01" },
      { officeType: "senate" },
      { officeType: "unknown", state: "CA" },
    ])
      expect(officialIntegrityCountry(row)).toBeUndefined();
  });
});
