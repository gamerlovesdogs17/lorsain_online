import { describe, expect, it } from "vitest";
import { isCompetitiveActionBlockedWhilePaused } from "./pause-action-gate";
import { deriveWorldLifecycleStatus } from "./world-timing-authoritative";

describe("leadership contest pause semantics", () => {
  it("treats party_leadership_contest as competitive (ballots/resolution)", () => {
    expect(isCompetitiveActionBlockedWhilePaused("party_leadership_contest")).toBe(true);
  });

  it("does not block generic browse/admin style actions", () => {
    expect(isCompetitiveActionBlockedWhilePaused("open_leadership_contest_prepare")).toBe(false);
    expect(isCompetitiveActionBlockedWhilePaused("browse")).toBe(false);
  });

  it("treats awaiting_launch as a non-running lifecycle for competitive gates", () => {
    expect(
      deriveWorldLifecycleStatus({
        officialStartedAt: null,
        paused: false,
        nextTickDueAt: null,
      }),
    ).toBe("awaiting_launch");
  });
});
