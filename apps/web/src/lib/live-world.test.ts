import { describe, expect, it } from "vitest";
import { readWorldMeta, resolveRegistrationMode } from "./live-world";

describe("readWorldMeta", () => {
  it("returns empty object for non-objects", () => {
    expect(readWorldMeta(null)).toEqual({});
    expect(readWorldMeta("x")).toEqual({});
  });

  it("preserves pause and registration fields", () => {
    const meta = readWorldMeta({
      paused: true,
      registrationMode: "invite",
      nextTickDueAt: "2028-01-02T00:00:00.000Z",
    });
    expect(meta.paused).toBe(true);
    expect(meta.registrationMode).toBe("invite");
    expect(meta.nextTickDueAt).toBe("2028-01-02T00:00:00.000Z");
  });
});

describe("resolveRegistrationMode", () => {
  it("honours explicit database open even when AUTH_MODE is invite", () => {
    expect(resolveRegistrationMode("open", "invite")).toBe("open");
  });

  it("honours explicit invite and closed from the database", () => {
    expect(resolveRegistrationMode("invite", "open")).toBe("invite");
    expect(resolveRegistrationMode("closed", "open")).toBe("closed");
  });

  it("falls back to AUTH_MODE only when database mode is unset", () => {
    expect(resolveRegistrationMode(undefined, "invite")).toBe("invite");
    expect(resolveRegistrationMode(null, "closed")).toBe("closed");
    expect(resolveRegistrationMode(undefined, "open")).toBe("open");
  });

  it("defaults to open when neither database nor env sets a mode", () => {
    expect(resolveRegistrationMode(undefined, "")).toBe("open");
    expect(resolveRegistrationMode(undefined, undefined)).toBe("open");
  });
});
