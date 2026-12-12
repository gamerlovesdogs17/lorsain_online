import { describe, expect, it } from "vitest";
import { readWorldMeta } from "./live-world";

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
