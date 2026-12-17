import { describe, expect, it } from "vitest";
import {
  buildTerenaPresidentialMandate,
  assertTerenaPresidentialMandate,
  terenaCivilDateTurn,
  terenaCivilDateReached,
  terenaPresidentialTermEnd,
  terenaPresidentialCycle,
  terenaCivilDateAtTurn,
  assertTerenaPresidentElectContinuity,
} from "./presidentialElection";

describe("Terena civil dates on the native calendar", () => {
  it("requires same-period vacancy custody after certification and before regular assumption", () => {
    const mandate = {
      ...buildTerenaPresidentialMandate("2028-10-14"),
      certification: {
        winnerCandidateId: "candidate",
        winnerIdentity: "npp:holder",
        countDigest: "frozen",
        at: new Date(0),
        turn: 39,
      },
    };
    const input = {
      mandate,
      officeId: "president",
      turn: 49,
      civilDate: "2029-01-01",
      vacancy: {
        receiptId: "receipt",
        officeId: "president",
        vacatedHolder: "npp:incumbent",
        cause: "resignation" as const,
        civilDate: "2029-01-01",
        turn: 49,
      },
    };
    expect(() => assertTerenaPresidentElectContinuity(input)).not.toThrow();
    expect(() => assertTerenaPresidentElectContinuity({ ...input, vacancy: undefined })).toThrow();
    expect(() => assertTerenaPresidentElectContinuity({ ...input, turn: 50 })).toThrow();
    expect(() => assertTerenaPresidentElectContinuity({ ...input, officeId: "other" })).toThrow();
    expect(() =>
      assertTerenaPresidentElectContinuity({
        ...input,
        mandate: { ...mandate, certification: { ...mandate.certification, turn: 50 } },
      })
    ).toThrow();
    expect(() =>
      assertTerenaPresidentElectContinuity({
        ...input,
        civilDate: "2029-01-20",
        vacancy: { ...input.vacancy, civilDate: "2029-01-20" },
      })
    ).toThrow();
  });
  it("observes vacancy dates on native periods and keeps founding offsets out of civil time", () => {
    expect(terenaCivilDateAtTurn(49, 2028)).toBe("2029-01-01");
    expect(terenaCivilDateAtTurn(50, 2028)).toBe("2029-01-08");
    expect(terenaCivilDateAtTurn(52, 2028)).toBe("2029-01-24");
    expect(terenaCivilDateAtTurn(69, 2028, { preIterationTurns: 20 })).toBe("2029-01-01");
    expect(() => terenaCivilDateAtTurn(49, 2028, { preIterationActive: true })).toThrow();
    expect(() => terenaCivilDateAtTurn(0, 2028)).toThrow();
  });
  it("preserves real month boundaries and the 48-turn year without a wall clock", () => {
    expect(terenaCivilDateTurn("2028-01-01", 2028)).toBe(1);
    expect(terenaCivilDateTurn("2028-02-01", 2028)).toBe(5);
    expect(terenaCivilDateTurn("2029-01-01", 2028)).toBe(49);
    expect(terenaCivilDateTurn("2028-02-29", 2028)).toBeCloseTo(5 + (28 * 4) / 29);
    expect(() => terenaCivilDateTurn("2029-02-29", 2028)).toThrow();
    expect(() => terenaCivilDateTurn("2029-01-20", 2028, { preIterationTurns: -1 })).toThrow();
  });
  it("processes the exact effective date at the first native observation, including founding offsets", () => {
    const boundary = terenaCivilDateTurn("2029-01-20", 2028);
    expect(terenaCivilDateReached("2029-01-20", Math.floor(boundary), 2028)).toBe(false);
    expect(terenaCivilDateReached("2029-01-20", Math.ceil(boundary), 2028)).toBe(true);
    expect(terenaCivilDateReached("2029-01-20", 1000, 2028, { preIterationActive: true })).toBe(
      false
    );
    expect(
      terenaCivilDateReached("2029-01-20", Math.ceil(boundary) + 20, 2028, {
        preIterationTurns: 20,
      })
    ).toBe(true);
    expect(
      terenaCivilDateReached("2029-01-20", Math.floor(boundary) + 20, 2028, {
        preIterationTurns: 20,
      })
    ).toBe(false);
  });
  it("accepts only the canonical regular October poll and January assumption", () => {
    const mandate = buildTerenaPresidentialMandate("2028-10-14");
    expect(mandate.assumptionDate).toBe("2029-01-20");
    expect(terenaPresidentialTermEnd(mandate)).toBe("2034-01-20");
    expect(terenaPresidentialCycle("2028-10-14", 2028)).toBe(1);
    expect(terenaPresidentialCycle("2033-10-08", 2028)).toBe(2);
    expect(() => terenaPresidentialCycle("2023-10-14", 2028)).toThrow();
    expect(() => buildTerenaPresidentialMandate("2028-10-15")).toThrow();
    expect(() =>
      assertTerenaPresidentialMandate({ ...mandate, assumptionDate: "2028-10-14" })
    ).toThrow();
    expect(() => assertTerenaPresidentialMandate(undefined)).toThrow();
  });
});
