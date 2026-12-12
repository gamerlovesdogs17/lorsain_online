import { describe, expect, it } from "vitest";
import { allCanonicalPartyPlatforms, getCanonicalPartyPlatform } from "./party-platforms";
import { CANON_PARTIES } from "./parties";
import { CANON_ISSUES } from "./issues";

describe("canonical party platforms", () => {
  it("covers every party and issue", () => {
    const all = allCanonicalPartyPlatforms();
    for (const p of CANON_PARTIES) {
      const platform = all[p.id] ?? getCanonicalPartyPlatform(p.id);
      expect(Object.keys(platform).length).toBe(CANON_ISSUES.length);
      for (const issue of CANON_ISSUES) {
        expect(platform[issue.id]).toBeGreaterThanOrEqual(-1);
        expect(platform[issue.id]).toBeLessThanOrEqual(1);
      }
    }
  });

  it("keeps Labour left of National Union on welfare/labor", () => {
    const lab = getCanonicalPartyPlatform("PARTY_LAB");
    const nu = getCanonicalPartyPlatform("PARTY_NU");
    expect(lab.ISS_LABOR!).toBeGreaterThan(nu.ISS_LABOR!);
    expect(lab.ISS_WELFARE!).toBeGreaterThan(nu.ISS_WELFARE!);
  });
});
