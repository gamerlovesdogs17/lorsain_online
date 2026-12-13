import { describe, expect, it } from "vitest";
import {
  freezeLeadershipChallengeCooldownsInMeta,
  resumeLeadershipChallengeCooldownsInMeta,
} from "./leadership-challenge-cooldown";

describe("leadership challenge cooldown pause freeze", () => {
  it("settles remaining time then clears lastTickAt on pause", () => {
    const started = Date.parse("2026-06-01T00:00:00.000Z");
    const pauseAt = started + 2 * 60 * 60 * 1000; // 2h later
    const meta = {
      leadershipChallengeCooldownByParty: {
        "party-a": {
          remainingMs: 72 * 60 * 60 * 1000,
          lastTickAt: new Date(started).toISOString(),
        },
      },
    };
    const frozen = freezeLeadershipChallengeCooldownsInMeta(meta, pauseAt);
    const entry = (frozen.leadershipChallengeCooldownByParty as Record<string, { remainingMs: number; lastTickAt: string | null }>)[
      "party-a"
    ];
    expect(entry).toBeDefined();
    expect(entry!.lastTickAt).toBeNull();
    expect(entry!.remainingMs).toBe(70 * 60 * 60 * 1000);
  });

  it("resumes ticking from remainingMs without wall-clock catch-up while paused", () => {
    const resumeAt = Date.parse("2026-06-10T00:00:00.000Z");
    const meta = {
      leadershipChallengeCooldownByParty: {
        "party-a": { remainingMs: 70 * 60 * 60 * 1000, lastTickAt: null },
      },
    };
    const resumed = resumeLeadershipChallengeCooldownsInMeta(meta, resumeAt);
    const entry = (resumed.leadershipChallengeCooldownByParty as Record<string, { remainingMs: number; lastTickAt: string | null }>)[
      "party-a"
    ];
    expect(entry).toBeDefined();
    expect(entry!.remainingMs).toBe(70 * 60 * 60 * 1000);
    expect(entry!.lastTickAt).toBe(new Date(resumeAt).toISOString());
  });
});
