import { describe, expect, it } from "vitest";
import {
  isEligibleNpcJusticeNominee,
  npcJusticeConfirmationChoice,
  npcJusticeNomineeQuality,
  rankNpcJusticeNominees,
  type NpcJusticeNomineeCandidate,
} from "./npcJudicialRules";

const candidate = (
  overrides: Partial<NpcJusticeNomineeCandidate> = {}
): NpcJusticeNomineeCandidate => ({
  id: "a",
  name: "Candidate A",
  party: "independent",
  currentOfficeType: null,
  retired: false,
  favorability: 50,
  politicalInfluence: 10,
  ...overrides,
});

describe("NPC judicial rules", () => {
  it("accepts only nonpartisan candidates without incompatible office", () => {
    expect(isEligibleNpcJusticeNominee(candidate({ background: "law" }))).toBe(true);
    expect(isEligibleNpcJusticeNominee(candidate({ party: "nonpartisan" }))).toBe(true);
    expect(isEligibleNpcJusticeNominee(candidate({ party: "5" }))).toBe(false);
    expect(isEligibleNpcJusticeNominee(candidate({ retired: true }))).toBe(false);
    expect(isEligibleNpcJusticeNominee(candidate({ currentOfficeType: "terAssembly" }))).toBe(
      false
    );
    expect(isEligibleNpcJusticeNominee(candidate({ currentOfficeType: "president" }))).toBe(false);
    expect(
      isEligibleNpcJusticeNominee(candidate({ currentOfficeType: "parliamentaryCabinet" }))
    ).toBe(false);
    expect(
      isEligibleNpcJusticeNominee(candidate({ currentOfficeType: "minister_of_finance" }))
    ).toBe(false);
  });

  it("ranks legal experience and standing and breaks ties deterministically", () => {
    const ranked = rankNpcJusticeNominees([
      candidate({ id: "b", name: "Business", background: "business" }),
      candidate({ id: "c", name: "Lawyer", background: "law" }),
      candidate({ id: "a", name: "Advocate", background: "law" }),
      candidate({ id: "x", name: "Partisan", party: "1", background: "law" }),
    ]);
    expect(ranked.map((row) => row.id)).toEqual(["a", "c", "b"]);
    expect(npcJusticeNomineeQuality(candidate({ background: "law" }))).toBeGreaterThan(
      npcJusticeNomineeQuality(candidate({ background: "business" }))
    );
    expect(
      npcJusticeNomineeQuality(candidate({ background: "law", favorability: 70 }))
    ).toBeGreaterThan(npcJusticeNomineeQuality(candidate({ background: "law" })));
  });

  it("lets the President's party and qualified nominees win broader support", () => {
    expect(
      npcJusticeConfirmationChoice({
        voterParty: "3",
        presidentParty: "3",
        voterStance: { economic: -4, social: -4 },
        nomineeStance: { economic: 4, social: 4 },
        nomineeQuality: 10,
      })
    ).toBe("for");
    expect(
      npcJusticeConfirmationChoice({
        voterParty: "1",
        presidentParty: "3",
        voterStance: { economic: -2.4, social: -1.9 },
        nomineeStance: { economic: 0, social: 0 },
        nomineeQuality: 50,
      })
    ).toBe("against");
    expect(
      npcJusticeConfirmationChoice({
        voterParty: "1",
        presidentParty: "3",
        voterStance: { economic: -2.4, social: -1.9 },
        nomineeStance: { economic: 0, social: 0 },
        nomineeQuality: 85,
      })
    ).toBe("for");
    expect(
      npcJusticeConfirmationChoice({
        voterParty: "independent",
        presidentParty: "3",
        nomineeStance: { economic: 0, social: 0 },
        nomineeQuality: 50,
      })
    ).toBe("abstain");
    expect(
      npcJusticeConfirmationChoice({
        voterParty: "independent",
        presidentParty: "3",
        nomineeStance: { economic: 0, social: 0 },
        nomineeQuality: 85,
      })
    ).toBe("for");
  });

  it("separates qualified, marginal and extreme nominees for opposition voters", () => {
    expect(
      npcJusticeConfirmationChoice({
        voterParty: "2",
        presidentParty: "3",
        voterStance: { economic: 4, social: 0 },
        nomineeStance: { economic: 0, social: 0 },
        nomineeQuality: 66,
      })
    ).toBe("for");
    expect(
      npcJusticeConfirmationChoice({
        voterParty: "2",
        presidentParty: "3",
        voterStance: { economic: 6, social: 0 },
        nomineeStance: { economic: 0, social: 0 },
        nomineeQuality: 66,
      })
    ).toBe("abstain");
    expect(
      npcJusticeConfirmationChoice({
        voterParty: "2",
        presidentParty: "3",
        voterStance: { economic: 8, social: 0 },
        nomineeStance: { economic: 0, social: 0 },
        nomineeQuality: 66,
      })
    ).toBe("against");
  });
});
