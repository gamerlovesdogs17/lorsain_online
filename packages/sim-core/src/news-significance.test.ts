import { describe, expect, it } from "vitest";
import {
  newsDedupeKey,
  newsSignificanceBand,
  rankNewsCandidates,
  shouldPublishNewsEvent,
} from "./news-significance";

describe("news-significance", () => {
  it("ranks elections above organising noise", () => {
    expect(newsSignificanceBand("election.resolved")).toBe("major");
    expect(newsSignificanceBand("political.organizing")).toBe("routine");
    expect(shouldPublishNewsEvent("politician.relocated")).toBe(false);
  });

  it("sorts candidates by weight then recency", () => {
    const ranked = rankNewsCandidates([
      { eventType: "political.organizing", createdAt: "2026-01-02" },
      { eventType: "election.resolved", createdAt: "2026-01-01" },
      { eventType: "npc.endorsement", createdAt: "2026-01-03" },
    ]);
    expect(ranked[0]?.eventType).toBe("election.resolved");
  });

  it("builds stable dedupe keys", () => {
    expect(newsDedupeKey("npc.endorsement", "pol-1", 12)).toBe("npc.endorsement:pol-1:12");
  });
});
