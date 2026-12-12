import { describe, expect, it } from "vitest";

/**
 * Pure helpers mirroring world-timing metadata semantics for pause / registration.
 * Full DB integrity tests remain in integration suites when DATABASE_URL is set.
 */
function readTiming(meta: Record<string, unknown>) {
  const mode = meta.registrationMode;
  return {
    paused: meta.paused === true,
    registrationMode:
      mode === "invite" || mode === "closed" || mode === "open" ? mode : "open",
    firstStart: !meta.officialStartedAt,
  };
}

describe("world timing metadata", () => {
  it("defaults registration to open", () => {
    expect(readTiming({}).registrationMode).toBe("open");
  });

  it("treats paused flag strictly", () => {
    expect(readTiming({ paused: true }).paused).toBe(true);
    expect(readTiming({ paused: "yes" }).paused).toBe(false);
  });

  it("detects first official start", () => {
    expect(readTiming({ paused: true }).firstStart).toBe(true);
    expect(readTiming({ officialStartedAt: "2028-01-01T00:00:00.000Z" }).firstStart).toBe(false);
  });
});
