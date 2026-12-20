import { describe, expect, it } from "vitest";
import {
  AUTH_MIGRATION_FENCE_FIELD,
  authMigrationFenceAbsentFilter,
  isAuthMigrationFenced,
} from "./sourceFence";
import { credentialSessionIsCurrent } from "./credentialSession";

describe("source migration fence", () => {
  it("uses the authMigrationFence field with an absent-field filter", () => {
    expect(AUTH_MIGRATION_FENCE_FIELD).toBe("authMigrationFence");
    expect(authMigrationFenceAbsentFilter()).toEqual({
      authMigrationFence: { $exists: false },
    });
  });

  it("treats only an absent field as unfenced", () => {
    expect(isAuthMigrationFenced(undefined)).toBe(false);
    expect(isAuthMigrationFenced(null)).toBe(false);
    expect(isAuthMigrationFenced({})).toBe(false);
    expect(isAuthMigrationFenced({ authMigrationFence: undefined })).toBe(true);
  });

  it("treats any present value, including malformed and null, as fenced", () => {
    for (const authMigrationFence of [null, {}, { operationId: "op" }, "fenced", 1, true, []]) {
      expect(isAuthMigrationFenced({ authMigrationFence })).toBe(true);
    }
  });

  it("denies the credential session for fenced accounts with otherwise valid tokens", () => {
    const payload = { userId: "u1", email: "a@b.c", username: "u", role: "user", iat: 10 };
    expect(credentialSessionIsCurrent("u1", { authMigrationFence: { op: 1 } }, payload)).toBe(
      false
    );
    expect(credentialSessionIsCurrent("u1", { authMigrationFence: null }, payload)).toBe(false);
    expect(credentialSessionIsCurrent("u1", {}, payload)).toBe(true);
  });
});
