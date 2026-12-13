import { describe, expect, it } from "vitest";

/** Mirrors GameShell chrome decision for auth statuses. */
function shouldShowSignInRegister(status: string, hasPlayer: boolean): boolean {
  if (hasPlayer) return false;
  if (status === "loading" || status === "unavailable") return false;
  return status === "unauthenticated";
}

function shouldShowPendingPill(status: string, hasPlayer: boolean): boolean {
  if (hasPlayer) return false;
  return status === "loading" || status === "unavailable";
}

describe("auth chrome decisions", () => {
  it("does not show Sign in while loading or unavailable", () => {
    expect(shouldShowSignInRegister("loading", false)).toBe(false);
    expect(shouldShowSignInRegister("unavailable", false)).toBe(false);
    expect(shouldShowPendingPill("loading", false)).toBe(true);
    expect(shouldShowPendingPill("unavailable", false)).toBe(true);
  });

  it("shows Sign in only when confirmed unauthenticated", () => {
    expect(shouldShowSignInRegister("unauthenticated", false)).toBe(true);
    expect(shouldShowPendingPill("unauthenticated", false)).toBe(false);
  });

  it("keeps player menu when authenticated identity exists", () => {
    expect(shouldShowSignInRegister("unavailable", true)).toBe(false);
    expect(shouldShowSignInRegister("loading", true)).toBe(false);
    expect(shouldShowPendingPill("unavailable", true)).toBe(false);
  });
});
