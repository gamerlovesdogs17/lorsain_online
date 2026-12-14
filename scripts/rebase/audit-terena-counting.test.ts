import { describe, expect, it } from "vitest";
import { auditTerenaCounting } from "./audit-terena-counting";

describe("Terena counting compatibility diagnostic", () => {
  it("checks all certified constituencies and exposes the unresolved engine differences", () => {
    const report = auditTerenaCounting();
    expect(report.constituencyCount).toBe(48);
    expect(report.matchingConstituencies).toBe(41);
    expect(report.different.map((row) => row.constituencyId)).toEqual([
      "C003",
      "C012",
      "C014",
      "C021",
      "C035",
      "C039",
      "C042",
    ]);
    expect(report.compatibleForActivation).toBe(false);
    expect(report.different.every((row) => row.missing.length === row.extra.length)).toBe(true);
    expect(report.unresolvedRequirements).toHaveLength(3);
  });
});
