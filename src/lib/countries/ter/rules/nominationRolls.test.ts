import { describe, expect, it } from "vitest";
import {
  assertTerenaNominationFrozenRoll,
  buildTerenaNominationBallot,
  buildTerenaNominationFrozenRoll,
  certifyTerenaNomination,
  terenaNominationRollKind,
} from "./nominationRolls";
import type { TerenaNominationEvidence } from "./nomination";

const id = (n: number) => `npp:${n.toString(16).padStart(24, "0")}`;
const receipt = (n: number) => n.toString(16).padStart(24, "0");
const provinces = Array.from({ length: 21 }, (_, i) => `P${String(i).padStart(2, "0")}`);
const members = [
  { identity: id(1), provinceId: provinces[0]! },
  { identity: id(2), provinceId: provinces[1]! },
  { identity: id(3), provinceId: provinces[0]! },
];
const base = {
  receiptId: receipt(10),
  contestReceiptId: receipt(11),
  candidates: [id(100), id(101)],
  members,
  delegates: [{ identity: id(2), provinceId: provinces[1]! }],
  supporters: [],
  provinces: provinces.map((provinceId, i) => ({ provinceId, voteStrength: i + 1 })),
  provinceIds: provinces,
  turn: 35,
  at: "2026-12-19T06:00:00Z",
};

function evidence(partyId: string, candidateIdentity: string): TerenaNominationEvidence {
  return {
    partyId,
    candidateIdentity,
    legallyEligible: true,
    authority: {
      partyId,
      receiptId: receipt(11),
      policy: "TER-DEV-NOMINATION-1",
    },
    memberNominations: [],
    caucusSize: 1,
    caucusEndorsements: [],
    registeredSupporter: true,
    provincialEndorsements: [],
    provinceIds: provinces,
  };
}

describe("frozen nomination roll rules", () => {
  it("maps every canonical party method to its approved voting roll", () => {
    expect(terenaNominationRollKind("PARTY_LAB")).toBe("member_union");
    expect(terenaNominationRollKind("PARTY_NU")).toBe("member");
    expect(terenaNominationRollKind("PARTY_CR")).toBe("supporter");
    expect(terenaNominationRollKind("PARTY_GRN")).toBe("convention");
    expect(terenaNominationRollKind("PARTY_RL")).toBe("provincial");
    expect(terenaNominationRollKind("PARTY_PM")).toBe("member");
    expect(() => terenaNominationRollKind("PARTY_IND")).toThrow();
  });

  it("freezes distinct sorted voters with equal weights for member and supporter parties", () => {
    const member = buildTerenaNominationFrozenRoll({
      ...base,
      canonicalPartyId: "PARTY_NU",
      candidates: [id(101), id(100)],
    });
    expect(member.kind).toBe("member");
    expect(member.candidates).toEqual([id(100), id(101)]);
    expect(member.voters.map((row) => row.identity)).toEqual([id(1), id(2), id(3)]);
    expect(member.voters.every((row) => row.exactWeight.numerator === "1")).toBe(true);
    const supporter = buildTerenaNominationFrozenRoll({
      ...base,
      canonicalPartyId: "PARTY_CR",
      supporters: [id(7), id(6)],
    });
    expect(supporter.kind).toBe("supporter");
    expect(supporter.voters.map((row) => row.identity)).toEqual([id(6), id(7)]);
    expect(() =>
      buildTerenaNominationFrozenRoll({ ...base, canonicalPartyId: "PARTY_CR", supporters: [] })
    ).toThrow("distinct registered supporter");
  });

  it("preserves Labour member and union college weights without duplication", () => {
    const roll = buildTerenaNominationFrozenRoll({
      ...base,
      canonicalPartyId: "PARTY_LAB",
      delegates: [{ identity: id(2), provinceId: provinces[1]! }],
    });
    expect(roll.kind).toBe("member_union");
    expect(roll.voters.reduce((sum, row) => sum + (row.memberWeight ?? 0), 0)).toBeCloseTo(0.8, 12);
    expect(roll.voters.reduce((sum, row) => sum + (row.unionWeight ?? 0), 0)).toBeCloseTo(0.2, 12);
    expect(roll.voters.reduce((sum, row) => sum + (row.weight ?? 0), 0)).toBeCloseTo(1, 12);
    expect(() =>
      buildTerenaNominationFrozenRoll({
        ...base,
        canonicalPartyId: "PARTY_LAB",
        delegates: [{ identity: id(9), provinceId: provinces[1]! }],
      })
    ).toThrow();
  });

  it("freezes convention delegates and provincial delegates through their approved colleges", () => {
    const convention = buildTerenaNominationFrozenRoll({
      ...base,
      canonicalPartyId: "PARTY_GRN",
      delegates: [
        { identity: id(2), provinceId: provinces[1]! },
        { identity: id(3), provinceId: provinces[0]! },
      ],
    });
    expect(convention.kind).toBe("convention");
    expect(convention.voters.map((row) => row.identity)).toEqual([id(2), id(3)]);
    const provincial = buildTerenaNominationFrozenRoll({
      ...base,
      canonicalPartyId: "PARTY_RL",
      delegates: [
        { identity: id(1), provinceId: provinces[0]! },
        { identity: id(2), provinceId: provinces[1]! },
      ],
    });
    expect(provincial.kind).toBe("provincial");
    expect(provincial.voters.map((row) => row.identity)).toEqual([id(1), id(2)]);
    expect(provincial.unrepresentedProvinces).toHaveLength(19);
    const total = provincial.voters.reduce((sum, row) => {
      const [n, d] = [row.exactWeight.numerator, row.exactWeight.denominator];
      return sum + Number(n) / Number(d);
    }, 0);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(1);
    expect(() =>
      buildTerenaNominationFrozenRoll({
        ...base,
        canonicalPartyId: "PARTY_RL",
        delegates: [{ identity: id(2), provinceId: provinces[0]! }],
      })
    ).toThrow("active party members");
  });

  it("stays deterministic for replay and rejects malformed custody", () => {
    const first = buildTerenaNominationFrozenRoll({ ...base, canonicalPartyId: "PARTY_NU" });
    const second = buildTerenaNominationFrozenRoll({ ...base, canonicalPartyId: "PARTY_NU" });
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(() => assertTerenaNominationFrozenRoll(undefined)).toThrow("no frozen roll");
    expect(() =>
      assertTerenaNominationFrozenRoll({ ...first, candidates: [id(100), id(100)] })
    ).toThrow("custody is invalid");
  });

  it("accepts only ranked frozen nominees from voters inside the frozen roll", () => {
    const roll = buildTerenaNominationFrozenRoll({
      ...base,
      canonicalPartyId: "PARTY_CR",
      supporters: [id(6)],
    });
    const ballot = buildTerenaNominationBallot({
      receiptId: receipt(20),
      contestReceiptId: receipt(11),
      roll,
      identity: id(6),
      preferences: [id(101), id(100)],
      turn: 35,
      at: "2026-12-19T06:00:00Z",
    });
    expect(ballot.preferences).toEqual([id(101), id(100)]);
    expect(() =>
      buildTerenaNominationBallot({
        receiptId: receipt(21),
        contestReceiptId: receipt(11),
        roll,
        identity: id(9),
        preferences: [id(100)],
        turn: 35,
        at: "2026-12-19T06:00:00Z",
      })
    ).toThrow("outside the frozen eligible roll");
    expect(() =>
      buildTerenaNominationBallot({
        receiptId: receipt(21),
        contestReceiptId: receipt(11),
        roll,
        identity: id(6),
        preferences: [id(100), id(100)],
        turn: 35,
        at: "2026-12-19T06:00:00Z",
      })
    ).toThrow("distinct ranked frozen nominees");
    expect(() =>
      buildTerenaNominationBallot({
        receiptId: receipt(21),
        contestReceiptId: receipt(11),
        roll,
        identity: id(6),
        preferences: [id(9)],
        turn: 35,
        at: "2026-12-19T06:00:00Z",
      })
    ).toThrow("distinct ranked frozen nominees");
    expect(() =>
      buildTerenaNominationBallot({
        receiptId: receipt(21),
        contestReceiptId: receipt(11),
        roll,
        identity: id(6),
        preferences: [id(100)],
        turn: 34,
        at: "2026-12-19T06:00:00Z",
      })
    ).toThrow("frozen contest and turn custody");
  });

  it("certifies a unique nominee from exact ranked ballots and rejects mismatched custody", () => {
    const roll = buildTerenaNominationFrozenRoll({
      ...base,
      canonicalPartyId: "PARTY_CR",
      supporters: [id(6), id(7), id(8)],
    });
    const evidenceRows = [evidence("PARTY_CR", id(100)), evidence("PARTY_CR", id(101))];
    const nominees = { [id(100)]: receipt(30), [id(101)]: receipt(31) };
    const ballot = (n: number, preferences: string[]) =>
      buildTerenaNominationBallot({
        receiptId: receipt(40 + n),
        contestReceiptId: receipt(11),
        roll,
        identity: id(6 + n),
        preferences,
        turn: 35,
        at: "2026-12-19T06:00:00Z",
      });
    const certified = certifyTerenaNomination({
      receiptId: receipt(50),
      contestReceiptId: receipt(11),
      roll,
      evidence: evidenceRows,
      ballots: [ballot(0, [id(100)]), ballot(1, [id(100)]), ballot(2, [id(101)])],
      nominees,
      turn: 36,
      at: "2026-12-19T06:00:00Z",
    });
    expect(certified.nomineeIdentity).toBe(id(100));
    expect(certified.nomineeCandidateId).toBe(receipt(30));
    expect(certified.count.elected).toEqual([id(100)]);
    expect(certified.count.eligibleVoters).toBe(3);
    expect(certified.count.abstentions).toBe(0);
    expect(() =>
      certifyTerenaNomination({
        receiptId: receipt(50),
        contestReceiptId: receipt(11),
        roll,
        evidence: evidenceRows.slice(0, 1),
        ballots: [ballot(0, [id(100)])],
        nominees,
        turn: 36,
        at: "2026-12-19T06:00:00Z",
      })
    ).toThrow("exact frozen qualified nominees");
    expect(() =>
      certifyTerenaNomination({
        receiptId: receipt(50),
        contestReceiptId: receipt(11),
        roll,
        evidence: evidenceRows,
        ballots: [ballot(0, [id(100)]), ballot(0, [id(100)])],
        nominees,
        turn: 36,
        at: "2026-12-19T06:00:00Z",
      })
    ).toThrow("disagree with the frozen contest");
  });
});
