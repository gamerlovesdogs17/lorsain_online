import { describe, expect, it } from "vitest";
import { CANON_PARTIES } from "./parties";
import {
  getNominationRule,
  getPartyOrgType,
  isJoinableParty,
  roleHasPermission,
} from "./party-rules";

describe("canonical party rules", () => {
  it("does not flatten all parties into identical nomination rules", () => {
    const rules = new Set(
      CANON_PARTIES.filter((p) => getPartyOrgType(p) === "membership_party").map(
        (p) => getNominationRule(p).ruleId,
      ),
    );
    expect(rules.size).toBeGreaterThan(1);
  });

  it("treats Independents as non-joinable aggregate", () => {
    const ind = CANON_PARTIES.find((p) => p.id === "PARTY_IND" || p.short === "IND");
    expect(ind).toBeTruthy();
    if (ind) {
      expect(getPartyOrgType(ind)).toBe("independent_aggregate");
      expect(isJoinableParty(ind.id)).toBe(false);
      expect(getNominationRule(ind).nominationAuthority).toBe("self");
    }
  });

  it("limits leadership permissions (not absolute admin)", () => {
    expect(roleHasPermission("leader", "appoint_officers")).toBe(true);
    expect(roleHasPermission("member", "appoint_officers")).toBe(false);
    expect(roleHasPermission("whip", "nominate_candidates")).toBe(false);
    expect(roleHasPermission("deputy", "nominate_candidates")).toBe(true);
    expect(roleHasPermission("leader", "manage_branding")).toBe(true);
    expect(roleHasPermission("member", "manage_branding")).toBe(false);
  });
});
