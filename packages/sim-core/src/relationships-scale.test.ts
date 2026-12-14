import { describe, expect, it } from "vitest";
import { publicRelationshipSignal } from "./relationships";

describe("affinity scale bridging", () => {
  it("maps agent −1…1 affinities via ×100 into public bands", () => {
    // |15| is the weak band → public signal "neutral" (not unknown)
    expect(publicRelationshipSignal(0.15 * 100).signal).toBe("neutral");
    expect(publicRelationshipSignal(0.1 * 100).signal).toBe("unknown");
    expect(publicRelationshipSignal(0.4 * 100).signal).toBe("friendly");
    expect(publicRelationshipSignal(-0.7 * 100).signal).toBe("rival");
  });
});
