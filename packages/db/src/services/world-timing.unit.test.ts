import { describe, expect, it } from "vitest";
import {
  deriveWorldLifecycleStatus,
  resolveRegistrationMode,
} from "./world-timing-authoritative";

describe("resolveRegistrationMode", () => {
  it("honours explicit database open over AUTH_MODE invite", () => {
    expect(resolveRegistrationMode("open", "invite")).toBe("open");
  });

  it("uses AUTH_MODE only when database mode is unset", () => {
    expect(resolveRegistrationMode(undefined, "invite")).toBe("invite");
    expect(resolveRegistrationMode(null, "closed")).toBe("closed");
  });

  it("defaults to open when neither is set", () => {
    expect(resolveRegistrationMode(undefined, undefined)).toBe("open");
  });
});

describe("deriveWorldLifecycleStatus", () => {
  it("distinguishes awaiting launch from running and paused", () => {
    expect(
      deriveWorldLifecycleStatus({
        officialStartedAt: null,
        paused: false,
        nextTickDueAt: null,
      }),
    ).toBe("awaiting_launch");
    expect(
      deriveWorldLifecycleStatus({
        officialStartedAt: "2028-01-01T00:00:00.000Z",
        paused: true,
        nextTickDueAt: "2028-01-02T00:00:00.000Z",
      }),
    ).toBe("paused");
    expect(
      deriveWorldLifecycleStatus({
        officialStartedAt: "2028-01-01T00:00:00.000Z",
        paused: false,
        nextTickDueAt: "2028-01-02T00:00:00.000Z",
      }),
    ).toBe("running");
  });

  it("does not report running without a due time", () => {
    expect(
      deriveWorldLifecycleStatus({
        officialStartedAt: "2028-01-01T00:00:00.000Z",
        paused: false,
        nextTickDueAt: null,
      }),
    ).toBe("unverified");
  });
});
