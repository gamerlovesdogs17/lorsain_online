import { describe, expect, it } from "vitest";
import { loginDeniedReason } from "./login-policy";

describe("loginDeniedReason", () => {
  it("blocks banned accounts from receiving a session", () => {
    expect(loginDeniedReason({ isBanned: true })).toBe("banned");
  });

  it("treats missing accounts as invalid credentials", () => {
    expect(loginDeniedReason(null)).toBe("invalid");
  });

  it("allows suspended (non-banned) accounts so they can appeal", () => {
    expect(loginDeniedReason({ isBanned: false, deletedAt: null })).toBeNull();
  });

  it("treats deleted accounts as invalid", () => {
    expect(loginDeniedReason({ isBanned: false, deletedAt: new Date() })).toBe("invalid");
  });
});
