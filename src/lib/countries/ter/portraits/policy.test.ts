import { describe, expect, it } from "vitest";
import {
  isTerenaPortraitEstablishedRole,
  isTerenaPortraitLeadershipRole,
  qualifiesOpeningFigureForPortrait,
} from "./policy";

describe("Terena selective portrait policy", () => {
  it("qualifies major officeholders and institutional leadership roles", () => {
    for (const role of [
      "president",
      "assembly_speaker",
      "minister",
      "party_leader",
      "floor_leader",
      "whip",
      "committee_chair",
      "chief_justice",
      "constitutional_court_judge",
      "governor",
      "mayor",
      "faction_chair",
    ]) {
      expect(isTerenaPortraitLeadershipRole(role)).toBe(true);
      expect(qualifiesOpeningFigureForPortrait({ roles: [{ type: role }] })).toBe(true);
    }
  });

  it("qualifies established opening figures and leaves ordinary members portraitless", () => {
    expect(isTerenaPortraitEstablishedRole("notable")).toBe(true);
    expect(qualifiesOpeningFigureForPortrait({ roles: [{ type: "notable" }] })).toBe(true);
    expect(qualifiesOpeningFigureForPortrait({ roles: [{ type: "assembly_member" }] })).toBe(false);
    expect(qualifiesOpeningFigureForPortrait({ roles: [] })).toBe(false);
    expect(qualifiesOpeningFigureForPortrait({})).toBe(false);
  });

  it("ignores malformed role entries", () => {
    expect(
      qualifiesOpeningFigureForPortrait({
        roles: [{ type: null }, { type: "minister" }],
      })
    ).toBe(true);
    expect(qualifiesOpeningFigureForPortrait({ roles: [{ type: null }] })).toBe(false);
  });
});
