import { describe, expect, it } from "vitest";
import {
  formatElectionTitle,
  humanizeInternalToken,
  scrubEmbeddedIds,
  stripConstituencyIdSuffix,
} from "./display-names";

describe("display-names", () => {
  it("strips constituency id suffixes from election titles", () => {
    expect(stripConstituencyIdSuffix("National Assembly general election — C044")).toBe(
      "National Assembly general election",
    );
    expect(stripConstituencyIdSuffix("Race (C012)")).toBe("Race");
  });

  it("formats candidacy titles with canonical constituency names", () => {
    const title = formatElectionTitle("National Assembly general election — C044", "C044");
    expect(title).not.toMatch(/C044/i);
    expect(title).toMatch(/National Assembly election/i);
    expect(title.includes("—")).toBe(true);
  });

  it("humanizes issue and province tokens", () => {
    expect(humanizeInternalToken("ISS_LABOR")).toMatch(/Labor/i);
    expect(humanizeInternalToken("P09")).not.toBe("P09");
  });

  it("scrubs embedded ids in free text", () => {
    const scrubbed = scrubEmbeddedIds("Debate in C044 about ISS_LABOR");
    expect(scrubbed).not.toMatch(/\bC044\b/);
    expect(scrubbed).not.toMatch(/ISS_LABOR/i);
  });
});
