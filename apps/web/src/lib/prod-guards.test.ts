import { afterEach, describe, expect, it } from "vitest";
import { assertProductionSafeEnv } from "./prod-guards";

describe("assertProductionSafeEnv", () => {
  const keys = [
    "NODE_ENV",
    "AUTH_DEV_AUTO_VERIFY",
    "DEV_FAST_ELECTIONS",
    "ALLOW_ACCELERATED_TICKS",
    "ALLOW_PLAYER_ELECTION_CREATE",
    "SESSION_SECRET",
    "DATABASE_URL",
    "AUTH_MODE",
  ] as const;
  const prev: Record<string, string | undefined> = {};

  afterEach(() => {
    for (const k of keys) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  });

  function snapshot() {
    for (const k of keys) prev[k] = process.env[k];
  }

  it("no-ops outside production", () => {
    snapshot();
    process.env.NODE_ENV = "development";
    process.env.AUTH_DEV_AUTO_VERIFY = "true";
    expect(() => assertProductionSafeEnv()).not.toThrow();
  });

  it("refuses AUTH_DEV_AUTO_VERIFY / DEV_FAST_ELECTIONS / ALLOW_PLAYER_ELECTION_CREATE in production", () => {
    snapshot();
    process.env.NODE_ENV = "production";
    process.env.SESSION_SECRET = "x".repeat(40);
    process.env.DATABASE_URL = "postgres://local/test";
    process.env.AUTH_MODE = "invite";
    process.env.AUTH_DEV_AUTO_VERIFY = "true";
    process.env.DEV_FAST_ELECTIONS = "true";
    process.env.ALLOW_PLAYER_ELECTION_CREATE = "true";
    expect(() => assertProductionSafeEnv()).toThrow(/Unsafe production environment/);
  });
});
