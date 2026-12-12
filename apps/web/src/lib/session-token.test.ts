import { describe, expect, it } from "vitest";
import { generateSessionToken, hashToken } from "./session-token";

describe("session tokens", () => {
  it("generates unique tokens and stable hashes", () => {
    const a = generateSessionToken();
    const b = generateSessionToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(40);
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).not.toBe(hashToken(b));
    expect(hashToken(a)).toMatch(/^[a-f0-9]{64}$/);
  });
});
