import { describe, expect, it } from "vitest";
import { terenaGeneratedPresidentialFacts } from "./presidentialEligibility";
import {
  TERENA_POLITICAL_BACKGROUNDS,
  terenaGeneratedPoliticalBackground,
} from "./politicalBackground";
import {
  terenaNominationDelegateRollNeedsReplacement,
  terenaPresidentialBallotNomineeGaps,
} from "./nominationAuthorization";
import type { TerenaNominationDelegateRoll } from "./nominationAuthorization";

const id = (n: number) => `npp:${String(n).padStart(24, "0")}`;

describe("native Terena political records", () => {
  it("creates deterministic eligibility facts from native identity and birth year", () => {
    const facts = terenaGeneratedPresidentialFacts({
      identity: id(1),
      birthYear: 1990,
      attestedAsOf: "2028-01-01",
    });
    expect(facts.source).toBe(`TER-GENERATED-IDENTITY:${id(1)}`);
    expect(facts.birthDate.startsWith("1990-")).toBe(true);
    expect(facts.citizenship).toBe("TER");
    expect(facts.residenceYearsLowerBound).toBeGreaterThanOrEqual(10);
    expect(facts.attestedAsOf).toBe("2028-01-01");
    expect(
      terenaGeneratedPresidentialFacts({
        identity: id(1),
        birthYear: 1990,
        attestedAsOf: "2028-01-31",
      }).birthDate
    ).toBe(facts.birthDate);
  });

  it("assigns a valid background and keeps a predecessor background for continuity", () => {
    const generated = terenaGeneratedPoliticalBackground({ identity: id(2) });
    expect(TERENA_POLITICAL_BACKGROUNDS).toContain(generated);
    expect(
      terenaGeneratedPoliticalBackground({ identity: id(3), predecessorBackground: "unions" })
    ).toBe("unions");
    expect(
      terenaGeneratedPoliticalBackground({ identity: id(4), predecessorBackground: "invented" })
    ).toBe(terenaGeneratedPoliticalBackground({ identity: id(4) }));
  });

  it("flags only stale delegate rolls for pre-freeze replacement", () => {
    const roll: TerenaNominationDelegateRoll = {
      kind: "union",
      authorizedBy: `npp:${"a".repeat(24)}`,
      authorizedTurn: 20,
      authorizedAt: "2026-01-01T00:00:00.000Z",
      contestReceiptId: "receipt",
      receiptId: "delegate-receipt",
      delegates: [{ identity: id(5), provinceId: "P01" }],
    };
    expect(
      terenaNominationDelegateRollNeedsReplacement({
        roll,
        activeMemberIdentities: [id(5)],
        unionBackgroundIdentities: [id(5)],
      }).needsReplacement
    ).toBe(false);
    const retired = terenaNominationDelegateRollNeedsReplacement({
      roll,
      activeMemberIdentities: [],
      unionBackgroundIdentities: [],
    });
    expect(retired).toEqual({ needsReplacement: true, staleIdentities: [id(5)] });
    expect(
      terenaNominationDelegateRollNeedsReplacement({
        roll,
        activeMemberIdentities: [id(5)],
        unionBackgroundIdentities: [],
      }).needsReplacement
    ).toBe(true);
  });

  it("detects missing certifications and empty presidential ballots", () => {
    expect(terenaPresidentialBallotNomineeGaps({ candidates: [] })).toHaveLength(1);
    expect(
      terenaPresidentialBallotNomineeGaps({
        candidates: [
          {
            id: "candidate-1",
            party: "1",
            canonicalPartyId: "PARTY_LAB",
            certifiedNomineeCandidateId: "candidate-1",
          },
          { id: "candidate-2", party: "independent" },
        ],
      })
    ).toEqual([]);
    expect(
      terenaPresidentialBallotNomineeGaps({
        candidates: [
          {
            id: "candidate-1",
            party: "1",
            canonicalPartyId: "PARTY_LAB",
            certifiedNomineeCandidateId: null,
          },
          { id: "candidate-3", party: "2", canonicalPartyId: null },
        ],
      })
    ).toHaveLength(2);
  });
});
