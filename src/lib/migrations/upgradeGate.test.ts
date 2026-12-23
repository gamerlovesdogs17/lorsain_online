import { describe, expect, it } from "vitest";
import {
  evaluateWorldUpgradeGate,
  WORLD_SCHEMA_VERSION,
  type WorldUpgradeLockDocument,
  type WorldUpgradeStateDocument,
} from "./upgradeGate";

const now = new Date("2026-12-22T12:00:00Z");
const future = new Date(now.getTime() + 60_000);
const past = new Date(now.getTime() - 60_000);

function state(overrides: Partial<WorldUpgradeStateDocument> = {}): WorldUpgradeStateDocument {
  return {
    _id: "__upgrade_state__",
    kind: "upgrade_state",
    status: "completed",
    worldSchemaVersion: WORLD_SCHEMA_VERSION,
    ...overrides,
  };
}

function lock(overrides: Partial<WorldUpgradeLockDocument> = {}): WorldUpgradeLockDocument {
  return {
    _id: "__upgrade_lock__",
    kind: "upgrade_lock",
    ownerId: "runner-1",
    acquiredAt: now,
    expiresAt: future,
    ...overrides,
  };
}

describe("evaluateWorldUpgradeGate", () => {
  it("allows turns on a completed world with no maintenance or active lease", () => {
    expect(evaluateWorldUpgradeGate({ state: state(), now }).blocked).toBe(false);
    expect(evaluateWorldUpgradeGate({ state: null, now }).blocked).toBe(false);
    expect(
      evaluateWorldUpgradeGate({ state: state(), lock: lock({ expiresAt: past }), now }).blocked
    ).toBe(false);
  });

  it("blocks an older application from mutating a world updated by newer code", () => {
    const gate = evaluateWorldUpgradeGate({
      state: state({ worldSchemaVersion: WORLD_SCHEMA_VERSION + 1 }),
      now,
    });
    expect(gate.blocked).toBe(true);
    expect(gate.code).toBe("schema_too_new");
    expect(gate.reason).toMatch(/newer version of Lorsain/);
  });

  it("blocks turns after a failed migration with the failing migration named", () => {
    const gate = evaluateWorldUpgradeGate({
      state: state({
        status: "failed",
        activeMigrationId: "2026-12-22-example",
        error: "index build failed",
      }),
      now,
    });
    expect(gate.blocked).toBe(true);
    expect(gate.code).toBe("upgrade_failed");
    expect(gate.reason).toContain("2026-12-22-example");
    expect(gate.reason).toContain("index build failed");
  });

  it("blocks turns during explicit maintenance mode", () => {
    const gate = evaluateWorldUpgradeGate({
      state: state(),
      maintenance: {
        _id: "__maintenance__",
        kind: "maintenance",
        enabled: true,
        reason: "schema cutover",
      },
      now,
    });
    expect(gate.blocked).toBe(true);
    expect(gate.code).toBe("maintenance");
    expect(gate.reason).toContain("schema cutover");
  });

  it("blocks turns while an upgrade lease is active and reports progress", () => {
    const gate = evaluateWorldUpgradeGate({
      state: state({ status: "running", activeMigrationId: "m1" }),
      lock: lock(),
      now,
    });
    expect(gate.blocked).toBe(true);
    expect(gate.code).toBe("upgrade_in_progress");
    expect(gate.reason).toContain("m1");
  });

  it("blocks turns when an upgrade was interrupted and its lease expired", () => {
    const gate = evaluateWorldUpgradeGate({
      state: state({ status: "running", activeMigrationId: "m1" }),
      lock: lock({ expiresAt: past }),
      now,
    });
    expect(gate.blocked).toBe(true);
    expect(gate.code).toBe("upgrade_interrupted");
    expect(gate.reason).toContain("m1");
  });

  it("blocks turns while another process holds an active lease even without a running state", () => {
    const gate = evaluateWorldUpgradeGate({ state: state(), lock: lock(), now });
    expect(gate.blocked).toBe(true);
    expect(gate.code).toBe("upgrade_in_progress");
  });

  it("prioritizes a failed upgrade over maintenance and an active lock", () => {
    const gate = evaluateWorldUpgradeGate({
      state: state({ status: "failed", activeMigrationId: "m1" }),
      lock: lock(),
      maintenance: { _id: "__maintenance__", kind: "maintenance", enabled: true },
      now,
    });
    expect(gate.code).toBe("upgrade_failed");
  });
});
