import { describe, expect, it } from "vitest";
import { deriveWorldLifecycleStatus, statusLabel } from "./world-status";

describe("deriveWorldLifecycleStatus", () => {
  const base = {
    officialStartedAt: "2026-01-01T00:00:00.000Z",
    paused: false,
    nextTickDueAt: "2026-01-02T00:00:00.000Z",
    lastTickAt: "2026-01-01T00:00:00.000Z",
    lastTickWorker: "worker-1",
    serverNowMs: Date.parse("2026-01-01T12:00:00.000Z"),
  };

  it("reports awaiting launch before official start", () => {
    expect(
      deriveWorldLifecycleStatus({ ...base, officialStartedAt: null }),
    ).toBe("awaiting_launch");
  });

  it("reports paused when metadata says paused", () => {
    expect(deriveWorldLifecycleStatus({ ...base, paused: true })).toBe("paused");
  });

  it("reports running when timing is present after official start", () => {
    expect(deriveWorldLifecycleStatus(base)).toBe("running");
    expect(
      deriveWorldLifecycleStatus({
        ...base,
        lastTickAt: null,
        lastTickWorker: null,
      }),
    ).toBe("running");
  });

  it("does not report running without verifiable timing", () => {
    expect(
      deriveWorldLifecycleStatus({
        ...base,
        nextTickDueAt: null,
        lastTickAt: null,
        lastTickWorker: null,
      }),
    ).toBe("unverified");
  });

  it("labels match the three public states plus unverified", () => {
    expect(statusLabel("awaiting_launch")).toMatch(/Awaiting official launch/i);
    expect(statusLabel("paused")).toMatch(/paused/i);
    expect(statusLabel("running")).toMatch(/running/i);
  });
});
