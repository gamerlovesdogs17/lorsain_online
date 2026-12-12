import { describe, expect, it } from "vitest";
import { countRcv, countRcvExact } from "./rcv";

describe("presidential RCV (IRV)", () => {
  it("elects a first-round majority winner", () => {
    const r = countRcv({
      candidateOrder: ["A", "B", "C"],
      ballots: [
        ...Array.from({ length: 60 }, () => ({ ranking: ["A", "B"] })),
        ...Array.from({ length: 25 }, () => ({ ranking: ["B", "C"] })),
        ...Array.from({ length: 15 }, () => ({ ranking: ["C", "B"] })),
      ],
    });
    expect(r.winner).toBe("A");
    expect(r.elected).toEqual(["A"]);
  });

  it("eliminates and transfers until a majority", () => {
    const r = countRcv({
      candidateOrder: ["A", "B", "C"],
      ballots: [
        ...Array.from({ length: 35 }, () => ({ ranking: ["A", "C"] })),
        ...Array.from({ length: 33 }, () => ({ ranking: ["B", "C"] })),
        ...Array.from({ length: 32 }, () => ({ ranking: ["C", "A"] })),
      ],
    });
    expect(r.winner).toBeTruthy();
    expect(["A", "B", "C"]).toContain(r.winner!);
    expect(r.eliminated.length).toBeGreaterThanOrEqual(1);
  });

  it("exact path returns a single elected winner", () => {
    const exact = countRcvExact({
      candidateOrder: ["X", "Y"],
      ballots: [
        { ranking: ["X", "Y"] },
        { ranking: ["X"] },
        { ranking: ["Y", "X"] },
      ],
    });
    expect(exact.elected).toHaveLength(1);
    expect(exact.elected[0]).toBe("X");
  });
});
