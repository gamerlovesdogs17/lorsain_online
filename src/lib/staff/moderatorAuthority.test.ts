import { describe, expect, it } from "vitest";
import { moderatorAccountActionDecision } from "./moderatorAuthority";

describe("moderator account action guard", () => {
  it("lets moderators and admins act on ordinary players", () => {
    expect(moderatorAccountActionDecision({ role: "moderator" }, { role: "player" })).toEqual({
      allowed: true,
    });
    expect(moderatorAccountActionDecision({ role: "admin" }, { role: "player" })).toEqual({
      allowed: true,
    });
    expect(
      moderatorAccountActionDecision({ role: "moderator" }, { role: "player", isAdmin: false })
    ).toEqual({ allowed: true });
    expect(moderatorAccountActionDecision({ role: "moderator" }, null)).toEqual({ allowed: true });
  });

  it("protects admins by role or flag from every moderator tool", () => {
    for (const target of [
      { role: "admin" },
      { role: "player", isAdmin: true },
      { role: "moderator", isAdmin: true },
    ]) {
      for (const actor of [{ role: "moderator" }, { role: "admin", isAdmin: true }]) {
        const result = moderatorAccountActionDecision(actor, target);
        expect(result.allowed).toBe(false);
        if (!result.allowed) expect(result.reason).toBe("admin_target");
      }
    }
  });

  it("stops moderators from acting on other staff accounts but lets admins do so", () => {
    for (const target of [{ role: "moderator" }, { role: "junior_dev" }]) {
      const modResult = moderatorAccountActionDecision({ role: "moderator" }, target);
      expect(modResult.allowed).toBe(false);
      if (!modResult.allowed) expect(modResult.reason).toBe("staff_target");
      expect(moderatorAccountActionDecision({ role: "admin", isAdmin: true }, target)).toEqual({
        allowed: true,
      });
    }
  });
});
