import { describe, expect, it } from "vitest";
import { isAccountSuspended, rejectIfSuspended } from "./account-gates";
import type { SessionAccount } from "./auth-session";

function acct(over: Partial<SessionAccount> = {}): SessionAccount {
  return {
    id: "a",
    username: "u",
    email: "u@example.test",
    emailVerified: true,
    role: "player",
    suspendedUntil: null,
    ...over,
  };
}

describe("account suspension gates", () => {
  it("allows non-suspended accounts", () => {
    expect(isAccountSuspended(acct())).toBe(false);
    expect(rejectIfSuspended(acct())).toBeNull();
  });

  it("blocks active suspensions", () => {
    const until = new Date(Date.now() + 60_000).toISOString();
    const a = acct({ suspendedUntil: until });
    expect(isAccountSuspended(a)).toBe(true);
    const res = rejectIfSuspended(a);
    expect(res?.status).toBe(403);
  });

  it("ignores expired suspensions", () => {
    const until = new Date(Date.now() - 60_000).toISOString();
    expect(isAccountSuspended(acct({ suspendedUntil: until }))).toBe(false);
  });
});
