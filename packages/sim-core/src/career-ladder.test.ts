import { describe, expect, it } from "vitest";
import {
  careerIntent,
  isCareerClimber,
  npcCareerStrength,
  pickCareerStep,
} from "./career-ladder";

describe("career ladder", () => {
  it("identifies climbers by ambition and strength", () => {
    expect(isCareerClimber({ ambition: 0.8, strength: 0.6 })).toBe(true);
    expect(isCareerClimber({ ambition: 0.5, strength: 0.9 })).toBe(false);
  });

  it("picks the most senior open step deterministically", () => {
    const pick = pickCareerStep(
      "assembly",
      [
        { id: "b", kind: "minister" as const },
        { id: "a", kind: "minister" as const },
        { id: "c", kind: "party_officer" as const },
      ],
      (o) => o.kind,
    );
    expect(pick?.id).toBe("a");
  });

  it("maps intents without hidden electoral truth", () => {
    const strength = npcCareerStrength({
      ambition: 0.9,
      partyLoyalty: 0.6,
      recognition: 0.5,
      office: "assembly",
    });
    expect(careerIntent({ ambition: 0.9, strength, office: "assembly" })).toBe(
      "seek_presidency",
    );
    expect(careerIntent({ ambition: 0.3, strength: 0.2, office: "none" })).toBe("hold");
  });
});
