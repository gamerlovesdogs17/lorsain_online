import { describe, expect, it } from "vitest";
import { justiceNomineePartyLabel, justicePartyLabel } from "./judicialDisplay";

describe("Constitutional Court party labels", () => {
  it("shows no current party for independent or unlabelled Justices", () => {
    expect(justicePartyLabel(null)).toBe("No party while serving");
    expect(justicePartyLabel("independent")).toBe("No party while serving");
    expect(justicePartyLabel("Nonpartisan")).toBe("No party while serving");
  });

  it("marks any recorded party as former affiliation", () => {
    expect(justicePartyLabel("Labour Party")).toBe(
      "Former party: Labour Party (no party while serving)"
    );
    expect(justiceNomineePartyLabel("independent")).toBe("No party affiliation");
    expect(justiceNomineePartyLabel("Civic Union")).toBe(
      "Formerly Civic Union; no party affiliation now"
    );
  });
});
