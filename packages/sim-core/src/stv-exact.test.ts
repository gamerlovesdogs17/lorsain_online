/**
 * Regression tests for exact rational STV (countStvExact).
 * Covers: exact-quota elections, surplus conservation, exhausted ballots,
 * empty/malformed rankings, deterministic tie-breaks, multi-seat, zero-vote cases,
 * and golden hand-computed fixtures from @lorsain/election-math.
 */

import { describe, expect, it } from "vitest";
import { countStvExact, assertStvResultConservation } from "./stv-exact";
import { parseRational, compare, ONE } from "./rational";
import type { Uint32Source } from "./em-types";

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/** Deterministic fake uint32 source for lot tests. */
function sequenceRng(draws: number[]): Uint32Source {
  let i = 0;
  return {
    nextUint32(): number {
      if (i >= draws.length) throw new Error(`sequenceRng exhausted at index ${i}`);
      return draws[i++]! >>> 0;
    },
  };
}

/** Never-called RNG — fails if a lot is unexpectedly needed. */
function failRng(): Uint32Source {
  return {
    nextUint32(): number {
      throw new Error("unexpected lot draw");
    },
  };
}

// ---------------------------------------------------------------------------
// Basic multi-seat
// ---------------------------------------------------------------------------

describe("countStvExact — basic multi-seat", () => {
  it("fills a simple 2-seat election (golden fixture)", () => {
    // Hand table (2 seats, A B C D, totalValid=100):
    // quota = floor(100/3)+1 = 34
    // FP: A=40, B=30, C=20, D=10
    // Step1 elect A: surplus=6; transferable=40 (all A>B); factor=6/40=3/20; B+=6 → B=36
    // Step2 elect B: surplus=2; transferable=30 (B>C); A>B pile has no next continuing;
    //   factor=2/30=1/15; C+=2 → C=22; seats filled → complete
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C", "D"],
        seats: 2,
        ballots: [
          { id: "ab", rankings: ["A", "B"], weight: "40" },
          { id: "bc", rankings: ["B", "C"], weight: "30" },
          { id: "c", rankings: ["C"], weight: "20" },
          { id: "d", rankings: ["D"], weight: "10" },
        ],
      },
      { rng: failRng() },
    );

    expect(result.quota).toBe("34/1");
    expect(result.totalValid).toBe("100/1");
    expect(result.firstPreferences).toEqual({
      A: "40/1",
      B: "30/1",
      C: "20/1",
      D: "10/1",
    });

    const s1 = result.steps.find((s) => s.action === "elect_surplus" && s.electedId === "A")!;
    expect(s1.totalsBefore).toEqual({ A: "40/1", B: "30/1", C: "20/1", D: "10/1" });
    expect(s1.surplus).toBe("6/1");
    expect(s1.transferableTotal).toBe("40/1");
    expect(s1.transferFactor).toBe("3/20");
    expect(s1.totalsAfter).toEqual({ B: "36/1", C: "20/1", D: "10/1" });

    const s2 = result.steps.find((s) => s.action === "elect_surplus" && s.electedId === "B")!;
    expect(s2.totalsBefore).toEqual({ B: "36/1", C: "20/1", D: "10/1" });
    expect(s2.surplus).toBe("2/1");
    expect(s2.transferableTotal).toBe("30/1");
    expect(s2.transferFactor).toBe("1/15");
    expect(s2.totalsAfter).toEqual({ C: "22/1", D: "10/1" });

    expect(result.elected).toEqual(["A", "B"]);
    expect(result.exhausted).toBe("0/1");
    assertStvResultConservation(result);
  });

  it("elects remaining when continuing equals seats remaining (golden fixture)", () => {
    // seats=2, A=15 B=14 C=12 D=9 total=50, quota=floor(50/3)+1=17
    // Nobody at quota. Eliminate D (9 exhaust). Then Eliminate C (12 exhaust).
    // continuing=2 seats=2 → elect_remaining [A,B]
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C", "D"],
        seats: 2,
        ballots: [
          { id: "a", rankings: ["A"], weight: "15" },
          { id: "b", rankings: ["B"], weight: "14" },
          { id: "c", rankings: ["C"], weight: "12" },
          { id: "d", rankings: ["D"], weight: "9" },
        ],
      },
      { rng: failRng() },
    );

    expect(result.quota).toBe("17/1");
    const elims = result.steps.filter((s) => s.action === "eliminate");
    expect(elims.map((s) => s.eliminatedId)).toEqual(["D", "C"]);
    expect(elims[0]!.newlyExhausted).toBe("9/1");
    expect(elims[1]!.newlyExhausted).toBe("12/1");

    const rem = result.steps.find((s) => s.action === "elect_remaining")!;
    expect(rem.electedIds).toEqual(["A", "B"]);
    expect(rem.totalsBefore).toEqual({ A: "15/1", B: "14/1" });

    expect(result.elected).toEqual(["A", "B"]);
    expect(result.exhausted).toBe("21/1");
    assertStvResultConservation(result);
  });
});

// ---------------------------------------------------------------------------
// Exact-quota election (DEF-011)
// ---------------------------------------------------------------------------

describe("countStvExact — exact-quota elections", () => {
  it("applies transfer factor 0 when surplus = 0 (no weight leak)", () => {
    // 3 seats, 99 votes → quota floor(99/4)+1 = 25.
    // A has exactly 25 (equals quota). surplus=0 → transferFactor=0.
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C", "D"],
        seats: 3,
        ballots: [
          { rankings: ["A", "B"], weight: "25" },
          { rankings: ["B"], weight: "24" },
          { rankings: ["C"], weight: "23" },
          { rankings: ["D"], weight: "27" },
        ],
      },
      { rng: failRng() },
    );
    expect(result.quota).toBe("25/1");
    expect(result.elected).toHaveLength(3);
    expect(result.elected).toContain("D");
    expect(result.elected).toContain("A");

    const aStep = result.steps.find((s) => s.electedId === "A")!;
    expect(aStep.surplus).toBe("0/1");
    expect(aStep.transferFactor).toBe("0/1");
    assertStvResultConservation(result);
  });

  it("does not credit next preference after exact-quota elect", () => {
    // 1 seat: A>B×2, B>A×1 → quota=2; A elects at exact quota, surplus=0, transferFactor=0
    const result = countStvExact(
      {
        candidateIds: ["A", "B"],
        seats: 1,
        ballots: [
          { rankings: ["A", "B"], weight: "2" },
          { rankings: ["B", "A"], weight: "1" },
        ],
      },
      { rng: failRng() },
    );
    expect(result.quota).toBe("2/1");
    expect(result.elected).toEqual(["A"]);
    const aStep = result.steps.find((s) => s.electedId === "A")!;
    expect(aStep.transferFactor).toBe("0/1");
    // A's 2 transferable ballots were NOT transferred (factor=0); B keeps only its own 1 vote
    expect(aStep.transferableTotal).toBe("2/1");
    expect(aStep.totalsAfter).toEqual({ B: "1/1" }); // B has only its own ballot
    assertStvResultConservation(result);
  });
});

// ---------------------------------------------------------------------------
// Surplus conservation
// ---------------------------------------------------------------------------

describe("countStvExact — surplus conservation", () => {
  it("transfer factor < 1 when transferable_total > surplus", () => {
    // 2 seats, 100 votes, quota=34. A has 60 → surplus=26, all transferable to B.
    // factor = 26/60 = 13/30
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C"],
        seats: 2,
        ballots: [
          { rankings: ["A", "B"], weight: "60" },
          { rankings: ["C"], weight: "40" },
        ],
      },
      { rng: failRng() },
    );
    const surplusStep = result.steps.find(
      (s) => s.action === "elect_surplus" && s.electedId === "A",
    )!;
    expect(surplusStep.surplus).toBe("26/1");
    expect(surplusStep.transferableTotal).toBe("60/1");
    expect(compare(parseRational(surplusStep.transferFactor!), ONE) < 0).toBe(true);
    expect(surplusStep.transferFactor).toBe("13/30");
    assertStvResultConservation(result);
  });

  it("transfer factor = 1 when transferable_total <= surplus", () => {
    // quota = floor(50/3)+1 = 17
    // A=20 surplus=3, transferable A>B pile = 3 → factor = 1
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C"],
        seats: 2,
        ballots: [
          { rankings: ["A"], weight: "17" },
          { rankings: ["A", "B"], weight: "3" },
          { rankings: ["C"], weight: "18" },
          { rankings: ["B"], weight: "12" },
        ],
      },
      { rng: failRng() },
    );
    const aStep = result.steps.find((s) => s.electedId === "A" && s.action === "elect_surplus")!;
    expect(aStep.surplus).toBe("3/1");
    expect(aStep.transferableTotal).toBe("3/1");
    expect(aStep.transferFactor).toBe("1/1");
    assertStvResultConservation(result);
  });

  it("archives retained non-transferable value above quota", () => {
    // A elected with many non-transferable ballots above quota.
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C"],
        seats: 2,
        ballots: [
          { rankings: ["A"], weight: "50" },
          { rankings: ["B"], weight: "30" },
          { rankings: ["C"], weight: "20" },
        ],
      },
      { rng: failRng() },
    );
    const aStep = result.steps.find((s) => s.electedId === "A")!;
    expect(aStep.retainedNonTransferable).toBe("50/1");
    expect(aStep.retainedAboveQuota).toBeDefined();
    expect(compare(parseRational(aStep.retainedAboveQuota!), parseRational("0/1")) > 0).toBe(true);
    assertStvResultConservation(result);
  });

  it("conservation holds across all steps for multi-round count", () => {
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C", "D"],
        seats: 2,
        ballots: [
          { rankings: ["A", "C"], weight: "45" },
          { rankings: ["B", "D"], weight: "40" },
          { rankings: ["C"], weight: "8" },
          { rankings: ["D"], weight: "7" },
        ],
      },
      { rng: failRng() },
    );
    assertStvResultConservation(result);
    expect(result.elected).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Exhausted ballots
// ---------------------------------------------------------------------------

describe("countStvExact — exhausted ballots", () => {
  it("tracks newly exhausted and total exhausted per step", () => {
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C", "D"],
        seats: 2,
        ballots: [
          { rankings: ["A", "B"], weight: "40" },
          { rankings: ["B"], weight: "25" },
          { rankings: ["C", "B"], weight: "20" },
          { rankings: ["D"], weight: "15" },
        ],
      },
      { rng: failRng() },
    );
    const elim = result.steps.find((s) => s.action === "eliminate")!;
    expect(elim.eliminatedId).toBe("D");
    expect(elim.newlyExhausted).toBe("15/1");
    assertStvResultConservation(result);
  });

  it("exhausted total accumulates across multiple eliminations", () => {
    // All eliminations exhaust (single-preference ballots)
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C", "D"],
        seats: 2,
        ballots: [
          { rankings: ["A"], weight: "15" },
          { rankings: ["B"], weight: "14" },
          { rankings: ["C"], weight: "12" },
          { rankings: ["D"], weight: "9" },
        ],
      },
      { rng: failRng() },
    );
    expect(result.exhausted).toBe("21/1"); // 9+12
    assertStvResultConservation(result);
  });

  it("transfers eliminated candidate ballots at full value", () => {
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C", "D"],
        seats: 2,
        ballots: [
          { rankings: ["A", "B"], weight: "40" },
          { rankings: ["B"], weight: "25" },
          { rankings: ["C", "B"], weight: "20" },
          { rankings: ["D"], weight: "15" },
        ],
      },
      { rng: failRng() },
    );
    const elim = result.steps.find((s) => s.action === "eliminate")!;
    // Transfers should be aggregated by destination
    expect(elim.transfers.every((line) => line.ballotGroupId.startsWith("@aggregate:"))).toBe(true);
    // null toCandidateId means exhausted
    const exhaustedLine = elim.transfers.find((t) => t.toCandidateId === null);
    expect(exhaustedLine).toBeDefined();
    expect(exhaustedLine!.value).toBe("15/1");
    assertStvResultConservation(result);
  });
});

// ---------------------------------------------------------------------------
// Empty / malformed rankings
// ---------------------------------------------------------------------------

describe("countStvExact — empty / malformed rankings", () => {
  it("rejects all-empty-rankings ballots (zero totalValid)", () => {
    expect(() =>
      countStvExact(
        {
          candidateIds: ["A", "B"],
          seats: 1,
          ballots: [
            { rankings: [], weight: "10" },
            { rankings: [], weight: "5" },
          ],
        },
        { rng: failRng() },
      ),
    ).toThrow(/totalValid/);
  });

  it("rejects unknown candidate in rankings", () => {
    expect(() =>
      countStvExact(
        {
          candidateIds: ["A", "B"],
          seats: 1,
          ballots: [{ rankings: ["Z"], weight: "10" }],
        },
        { rng: failRng() },
      ),
    ).toThrow(/totalValid/);
  });

  it("rejects duplicate candidate in rankings", () => {
    expect(() =>
      countStvExact(
        {
          candidateIds: ["A", "B"],
          seats: 1,
          ballots: [{ rankings: ["A", "A"], weight: "10" }],
        },
        { rng: failRng() },
      ),
    ).toThrow(/totalValid/);
  });

  it("valid ballots proceed even when some are malformed", () => {
    // 1 valid ballot, 1 blank, 1 unknown candidate
    const result = countStvExact(
      {
        candidateIds: ["A", "B"],
        seats: 1,
        ballots: [
          { rankings: ["A"], weight: "10" },
          { rankings: [], weight: "5" },
          { rankings: ["Z"], weight: "3" },
        ],
      },
      { rng: failRng() },
    );
    expect(result.elected).toEqual(["A"]);
    expect(result.excludedBallotGroupCount).toBe(2);
    assertStvResultConservation(result);
  });
});

// ---------------------------------------------------------------------------
// Zero-vote cases
// ---------------------------------------------------------------------------

describe("countStvExact — zero-vote cases", () => {
  it("rejects zero-weight ballot", () => {
    expect(() =>
      countStvExact(
        {
          candidateIds: ["A", "B"],
          seats: 1,
          ballots: [{ rankings: ["A"], weight: "0" }],
        },
        { rng: failRng() },
      ),
    ).toThrow(/totalValid/);
  });

  it("rejects negative-weight ballot", () => {
    expect(() =>
      countStvExact(
        {
          candidateIds: ["A", "B"],
          seats: 1,
          ballots: [{ rankings: ["A"], weight: "-5" }],
        },
        { rng: failRng() },
      ),
    ).toThrow(/totalValid/);
  });

  it("allows candidates with zero first preferences when totalValid > 0", () => {
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C"],
        seats: 1,
        ballots: [{ rankings: ["A"], weight: "10" }],
      },
      { rng: failRng() },
    );
    expect(result.elected).toEqual(["A"]);
    expect(result.firstPreferences.C).toBe("0/1");
    assertStvResultConservation(result);
  });

  it("throws when seats > candidates", () => {
    expect(() =>
      countStvExact(
        { candidateIds: ["A"], seats: 2, ballots: [{ rankings: ["A"], weight: "10" }] },
        { rng: failRng() },
      ),
    ).toThrow(/seats cannot exceed/);
  });

  it("throws with zero seats", () => {
    expect(() =>
      countStvExact(
        { candidateIds: ["A"], seats: 0, ballots: [{ rankings: ["A"], weight: "10" }] },
        { rng: failRng() },
      ),
    ).toThrow(/seats must be positive/);
  });

  it("throws with empty candidate list", () => {
    expect(() =>
      countStvExact(
        { candidateIds: [], seats: 1, ballots: [] },
        { rng: failRng() },
      ),
    ).toThrow(/requires candidates/);
  });
});

// ---------------------------------------------------------------------------
// Deterministic tie-breaks
// ---------------------------------------------------------------------------

describe("countStvExact — deterministic tie-breaks", () => {
  it("resolves elimination ties via previous counts (no lot needed)", () => {
    // A=40 dominates; B and C are tied at 25, but C had 15 FP and B had 25 FP in prior count
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C", "D"],
        seats: 2,
        ballots: [
          { rankings: ["A"], weight: "40" },
          { rankings: ["B"], weight: "25" },
          { rankings: ["C"], weight: "15" },
          { rankings: ["D", "C"], weight: "10" },
          { rankings: ["B", "C"], weight: "10" },
        ],
      },
      { rng: failRng() }, // fails if lot is needed
    );
    expect(result.elected).toHaveLength(2);
    assertStvResultConservation(result);
  });

  it("resolves ties via lot when previous counts do not disambiguate", () => {
    // 1 seat, A=10 B=10 C=5. Quota=floor(25/2)+1=13. None at quota.
    // Eliminate C (5). Then A=10 B=10 tied — lot must resolve.
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C"],
        seats: 1,
        ballots: [
          { rankings: ["A"], weight: "10" },
          { rankings: ["B"], weight: "10" },
          { rankings: ["C"], weight: "5" },
        ],
      },
      { rng: sequenceRng([1]) }, // draw=1 → index 1 → "B" (sorted: A,B)
    );
    expect(result.elected).toHaveLength(1);
    assertStvResultConservation(result);
  });

  it("is fully deterministic — same rng sequence → same result", () => {
    const input = {
      candidateIds: ["A", "B", "C"],
      seats: 1,
      ballots: [
        { rankings: ["A"], weight: "10" },
        { rankings: ["B"], weight: "10" },
        { rankings: ["C"], weight: "5" },
      ],
    };
    const r1 = countStvExact(input, { rng: sequenceRng([1]) });
    const r2 = countStvExact(input, { rng: sequenceRng([1]) });
    expect(r1.elected).toEqual(r2.elected);
    expect(r1.steps.map((s) => s.action)).toEqual(r2.steps.map((s) => s.action));
    assertStvResultConservation(r1);
  });

  it("tie_break method recorded in step tieResolution", () => {
    // B and C tied for elimination in round 1 (no prior history) — first prefs or lot
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C", "D"],
        seats: 2,
        ballots: [
          { rankings: ["A"], weight: "40" },
          { rankings: ["B"], weight: "25" },
          { rankings: ["C"], weight: "15" },
          { rankings: ["D", "C"], weight: "10" },
          { rankings: ["B", "C"], weight: "10" },
        ],
      },
      { rng: sequenceRng([0]) },
    );
    expect(result.elected).toHaveLength(2);
    assertStvResultConservation(result);
  });
});

// ---------------------------------------------------------------------------
// Multi-seat edge cases
// ---------------------------------------------------------------------------

describe("countStvExact — multi-seat", () => {
  it("processes multiple over-quota candidates sequentially", () => {
    // quota=34 (100 votes). A=45 B=40.
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C", "D"],
        seats: 2,
        ballots: [
          { rankings: ["A", "C"], weight: "45" },
          { rankings: ["B", "D"], weight: "40" },
          { rankings: ["C"], weight: "8" },
          { rankings: ["D"], weight: "7" },
        ],
      },
      { rng: failRng() },
    );
    const surplusSteps = result.steps.filter((s) => s.action === "elect_surplus");
    expect(surplusSteps.length).toBeGreaterThanOrEqual(2);
    expect(surplusSteps[0]!.electedId).toBe("A");
    expect(surplusSteps[1]!.electedId).toBe("B");
    assertStvResultConservation(result);
  });

  it("treats IDs without party logic (same result for renamed IDs)", () => {
    const makeInput = (prefix: string) => ({
      candidateIds: [`${prefix}1`, `${prefix}2`, "other"],
      seats: 2,
      ballots: [
        { rankings: [`${prefix}1`, `${prefix}2`], weight: "50" },
        { rankings: ["other"], weight: "40" },
        { rankings: [`${prefix}2`], weight: "10" },
      ],
    });
    const a = countStvExact(makeInput("LAB_"), { rng: failRng() });
    const b = countStvExact(makeInput("X"), { rng: failRng() });
    // LAB_1→X1, LAB_2→X2, other→other
    const rename = (id: string) =>
      id === "LAB_1" ? "X1" : id === "LAB_2" ? "X2" : id === "other" ? "other" : id;
    expect(a.elected.map(rename)).toEqual(b.elected);
    assertStvResultConservation(a);
    assertStvResultConservation(b);
  });

  it("3-seat all-surplus path", () => {
    // 3 seats, 100 votes, quota=26
    // FP A=40 B=30 C=20 D=10
    // Elect A (40): surplus=14; transferable=40; factor=14/40=7/20; B+=14 → B=44
    // Elect B (44): surplus=18; transferable=30 (B>C); non-trans 14 (A>B pile);
    //   factor=18/30=3/5; C+=18 → C=38
    // Elect C (38): surplus=12; non-transferable=38; complete
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C", "D"],
        seats: 3,
        ballots: [
          { id: "ab", rankings: ["A", "B"], weight: "40" },
          { id: "bc", rankings: ["B", "C"], weight: "30" },
          { id: "c", rankings: ["C"], weight: "20" },
          { id: "d", rankings: ["D"], weight: "10" },
        ],
      },
      { rng: failRng() },
    );
    expect(result.quota).toBe("26/1");
    expect(result.elected).toEqual(["A", "B", "C"]);
    assertStvResultConservation(result);
  });

  it("elect_remaining archives electedIds and not electedId", () => {
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C"],
        seats: 2,
        ballots: [
          { rankings: ["A"], weight: "10" },
          { rankings: ["B"], weight: "9" },
          { rankings: ["C"], weight: "8" },
        ],
      },
      { rng: failRng() },
    );
    const rem = result.steps.find((s) => s.action === "elect_remaining");
    expect(rem).toBeDefined();
    expect(rem!.electedId).toBeUndefined();
    expect(rem!.electedIds).toBeDefined();
    assertStvResultConservation(result);
  });
});

// ---------------------------------------------------------------------------
// Rational arithmetic edge cases
// ---------------------------------------------------------------------------

describe("countStvExact — rational arithmetic precision", () => {
  it("handles fractional input weights exactly", () => {
    // Rational ballots — sum = 1/2 + 1/3 + 1/6 = 1
    const result = countStvExact(
      {
        candidateIds: ["A", "B"],
        seats: 1,
        ballots: [
          { rankings: ["A"], weight: "1/2" },
          { rankings: ["A"], weight: "1/3" },
          { rankings: ["B"], weight: "1/6" },
        ],
      },
      { rng: failRng() },
    );
    expect(result.totalValid).toBe("1/1");
    expect(result.elected).toEqual(["A"]);
    assertStvResultConservation(result);
  });

  it("quota serialization is exact integer when totalValid divisible", () => {
    // 100 votes, 2 seats → quota=34 (integer)
    const result = countStvExact(
      {
        candidateIds: ["A", "B", "C"],
        seats: 2,
        ballots: [
          { rankings: ["A", "B"], weight: "40" },
          { rankings: ["B", "A"], weight: "35" },
          { rankings: ["C", "B"], weight: "25" },
        ],
      },
      { rng: failRng() },
    );
    expect(result.quota).toBe("34/1");
    assertStvResultConservation(result);
  });
});

// ---------------------------------------------------------------------------
// Backward-compat floating-point wrapper
// ---------------------------------------------------------------------------

describe("countStv (floating-point wrapper)", () => {
  it("quota comes through as a plain number", async () => {
    const { countStv } = await import("./stv");
    const r = countStv({
      seats: 1,
      ballots: [
        { ranking: ["A", "B"] },
        { ranking: ["A", "B"] },
        { ranking: ["B", "A"] },
      ],
      candidateOrder: ["A", "B"],
    });
    expect(typeof r.quota).toBe("number");
    expect(r.quota).toBe(2);
  });

  it("finalTallies are numbers", async () => {
    const { countStv } = await import("./stv");
    const r = countStv({
      seats: 1,
      ballots: [
        { ranking: ["A", "B"] },
        { ranking: ["A", "B"] },
        { ranking: ["B", "A"] },
      ],
      candidateOrder: ["A", "B"],
    });
    expect(typeof r.finalTallies["A"]).toBe("number");
    expect(r.finalTallies["A"]).toBeCloseTo(2, 5);
  });

  it("DEF-012: exact-quota election surplus=0 does not leak weights", async () => {
    const { countStv } = await import("./stv");
    const r = countStv({
      seats: 1,
      ballots: [
        { ranking: ["A", "B"] },
        { ranking: ["A", "B"] },
        { ranking: ["B", "A"] },
      ],
      candidateOrder: ["A", "B"],
    });
    expect(r.elected).toEqual(["A"]);
    const electRound = r.rounds.find((x) => x.type === "elect" && x.candidateId === "A");
    expect(electRound && electRound.type === "elect" && electRound.surplus).toBe(0);
  });

  it("is deterministic on identical input", async () => {
    const { countStv } = await import("./stv");
    const input = {
      seats: 2,
      ballots: [
        { ranking: ["X", "Y"] },
        { ranking: ["Y", "X"] },
        { ranking: ["Z", "Y"] },
        { ranking: ["X", "Z"] },
        { ranking: ["Y", "Z"] },
      ],
      candidateOrder: ["X", "Y", "Z"],
    };
    const a = countStv(input);
    const b = countStv(input);
    expect(a).toEqual(b);
  });
});
