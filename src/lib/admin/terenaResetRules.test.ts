import { describe, expect, it } from "vitest";
import {
  TERENA_RESET_CONFIRMATION,
  allowedResetDatabaseFromEnv,
  isLocalMongoHost,
  terenaNativeResetGuard,
  terenaResetConfirmationMatches,
} from "./terenaResetRules";
import { terenaResetFinalStateProblems } from "./terenaNativeReset";

const base = {
  databaseName: "lorsain-2-dev-terena-reset-check",
  applicationDatabaseName: "lorsain-2-dev-terena-reset-check",
  explicitAllowedDatabase: null,
  mongoHosts: ["127.0.0.1"],
  replicaSet: "rs0",
  isWritablePrimary: true,
};

describe("native Terena reset guards", () => {
  it("allows the selected isolated development database on a local primary", () => {
    expect(terenaNativeResetGuard(base)).toEqual({
      allowed: true,
      targetKind: "isolated-development",
      reasons: [],
    });
  });

  it("requires the exact environment-named database when outside the pattern", () => {
    const explicit = {
      ...base,
      databaseName: "lorsain-beta",
      applicationDatabaseName: "lorsain-beta",
      explicitAllowedDatabase: "lorsain-beta",
    };
    expect(terenaNativeResetGuard(explicit).allowed).toBe(true);
    expect(terenaNativeResetGuard(explicit).targetKind).toBe("explicit-allowlist");
    expect(
      terenaNativeResetGuard({ ...explicit, explicitAllowedDatabase: "lorsain-beta-2" }).allowed
    ).toBe(false);
    expect(
      terenaNativeResetGuard({
        ...base,
        databaseName: "lorsain-production",
        applicationDatabaseName: "lorsain-production",
      }).allowed
    ).toBe(false);
  });

  it("blocks a different application database, remote hosts and non-primary nodes", () => {
    expect(terenaNativeResetGuard({ ...base, applicationDatabaseName: "other" }).allowed).toBe(
      false
    );
    expect(terenaNativeResetGuard({ ...base, mongoHosts: ["10.0.0.5"] }).allowed).toBe(false);
    expect(terenaNativeResetGuard({ ...base, mongoHosts: [] }).allowed).toBe(false);
    expect(terenaNativeResetGuard({ ...base, replicaSet: "rs1" }).allowed).toBe(false);
    expect(terenaNativeResetGuard({ ...base, isWritablePrimary: false }).allowed).toBe(false);
  });

  it("normalizes host and allowlist checks", () => {
    expect(isLocalMongoHost("localhost")).toBe(true);
    expect(isLocalMongoHost("::1")).toBe(true);
    expect(isLocalMongoHost("mongo.internal")).toBe(false);
    expect(allowedResetDatabaseFromEnv("  lorsain-beta  ")).toBe("lorsain-beta");
    expect(allowedResetDatabaseFromEnv("   ")).toBeNull();
  });

  it("requires the exact typed confirmation", () => {
    expect(terenaResetConfirmationMatches(TERENA_RESET_CONFIRMATION)).toBe(true);
    expect(terenaResetConfirmationMatches(` ${TERENA_RESET_CONFIRMATION} `)).toBe(true);
    expect(terenaResetConfirmationMatches("reset terena")).toBe(false);
    expect(terenaResetConfirmationMatches("")).toBe(false);
  });
});

describe("native reset final-state verification", () => {
  const valid = {
    preset: "2028-default",
    currentTurn: 1,
    currentYear: 2028,
    startingYear: 2028,
    isActive: false,
    nextScheduledTurn: null,
    developmentPreset: "2028-default",
  };

  it("accepts a paused January 2028 Turn 1 world with the development marker", () => {
    expect(terenaResetFinalStateProblems(valid)).toEqual([]);
  });

  it("rejects missing, active or misdated worlds", () => {
    expect(terenaResetFinalStateProblems(null)).toHaveLength(1);
    expect(terenaResetFinalStateProblems({ ...valid, currentTurn: 2 }).length).toBeGreaterThan(0);
    expect(terenaResetFinalStateProblems({ ...valid, isActive: true }).length).toBeGreaterThan(0);
    expect(
      terenaResetFinalStateProblems({ ...valid, nextScheduledTurn: 5 }).length
    ).toBeGreaterThan(0);
    expect(terenaResetFinalStateProblems({ ...valid, currentYear: 2029 }).length).toBeGreaterThan(
      0
    );
    expect(
      terenaResetFinalStateProblems({ ...valid, preset: "2019-default" }).length
    ).toBeGreaterThan(0);
    expect(
      terenaResetFinalStateProblems({ ...valid, developmentPreset: null }).length
    ).toBeGreaterThan(0);
  });
});
