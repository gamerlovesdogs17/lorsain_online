import { describe, expect, it } from "vitest";
import { deriveWorldLifecycleStatus, statusLabel } from "./world-status";

describe("deriveWorldLifecycleStatus", () => {
  it("reports awaiting launch before official start", () => {
    expect(
      deriveWorldLifecycleStatus({
        officialStartedAt: null,
        paused: false,
        nextTickDueAt: null,
      }),
    ).toBe("awaiting_launch");
  });

  it("reports paused when metadata says paused", () => {
    expect(
      deriveWorldLifecycleStatus({
        officialStartedAt: "2026-01-01T00:00:00.000Z",
        paused: true,
        nextTickDueAt: "2026-01-02T00:00:00.000Z",
      }),
    ).toBe("paused");
  });

  it("reports running when timing is present after official start", () => {
    expect(
      deriveWorldLifecycleStatus({
        officialStartedAt: "2026-01-01T00:00:00.000Z",
        paused: false,
        nextTickDueAt: "2026-01-02T00:00:00.000Z",
      }),
    ).toBe("running");
  });

  it("does not report running without verifiable timing", () => {
    expect(
      deriveWorldLifecycleStatus({
        officialStartedAt: "2026-01-01T00:00:00.000Z",
        paused: false,
        nextTickDueAt: null,
      }),
    ).toBe("unverified");
  });

  it("labels match the public states", () => {
    expect(statusLabel("awaiting_launch")).toMatch(/Awaiting official launch/i);
    expect(statusLabel("paused")).toMatch(/paused/i);
    expect(statusLabel("running")).toMatch(/running/i);
  });
});
