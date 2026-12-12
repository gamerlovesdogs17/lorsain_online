import { describe, expect, it } from "vitest";
import { showAdminControlsFromSettings } from "./admin-ui-preference";

describe("showAdminControlsFromSettings", () => {
  it("defaults to enabled", () => {
    expect(showAdminControlsFromSettings(null)).toBe(true);
    expect(showAdminControlsFromSettings({})).toBe(true);
  });

  it("respects explicit false without changing authorization semantics", () => {
    expect(showAdminControlsFromSettings({ showAdminControls: false })).toBe(false);
    expect(showAdminControlsFromSettings({ showAdminControls: true })).toBe(true);
  });
});
