import { describe, expect, it } from "vitest";
import { publicRelationshipSignal } from "./relationships";

describe("publicRelationshipSignal", () => {
  it("never returns raw affinity", () => {
    const result = publicRelationshipSignal(84);
    expect(result.signal).toBe("ally");
    expect(result.band).toBe("strong");
    expect(Object.keys(result)).not.toContain("affinity");
  });
  it("maps near-zero to unknown", () => {
    expect(publicRelationshipSignal(5).signal).toBe("unknown");
  });
});