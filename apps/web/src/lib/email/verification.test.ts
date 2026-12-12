import { describe, expect, it } from "vitest";
import { isDevAutoVerifyEnabled } from "./verification";

describe("email verification guards", () => {
  it("never auto-verifies when NODE_ENV=production", () => {
    const prevNode = process.env.NODE_ENV;
    const prevFlag = process.env.AUTH_DEV_AUTO_VERIFY;
    process.env.NODE_ENV = "production";
    process.env.AUTH_DEV_AUTO_VERIFY = "true";
    expect(isDevAutoVerifyEnabled()).toBe(false);
    process.env.NODE_ENV = prevNode;
    process.env.AUTH_DEV_AUTO_VERIFY = prevFlag;
  });

  it("allows auto-verify only in non-production when flag set", () => {
    const prevNode = process.env.NODE_ENV;
    const prevFlag = process.env.AUTH_DEV_AUTO_VERIFY;
    process.env.NODE_ENV = "test";
    process.env.AUTH_DEV_AUTO_VERIFY = "true";
    expect(isDevAutoVerifyEnabled()).toBe(true);
    process.env.AUTH_DEV_AUTO_VERIFY = "false";
    expect(isDevAutoVerifyEnabled()).toBe(false);
    process.env.NODE_ENV = prevNode;
    process.env.AUTH_DEV_AUTO_VERIFY = prevFlag;
  });
});
