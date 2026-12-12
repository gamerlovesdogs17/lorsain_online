import { describe, expect, it } from "vitest";
import { countIrv, countStv } from "./stv";

describe("STV Droop", () => {
  it("elects clear majority in single seat (IRV)", () => {
    const r = countIrv(
      [
        { ranking: ["A", "B"] },
        { ranking: ["A", "C"] },
        { ranking: ["B", "A"] },
        { ranking: ["A"] },
      ],
      ["A", "B", "C"],
    );
    expect(r.elected).toEqual(["A"]);
    expect(r.quota).toBe(Math.floor(4 / 2) + 1);
  });

  it("fills multiple seats with transfers", () => {
    const ballots = [
      ...Array.from({ length: 10 }, () => ({ ranking: ["A", "B", "C"] })),
      ...Array.from({ length: 6 }, () => ({ ranking: ["B", "C", "A"] })),
      ...Array.from({ length: 5 }, () => ({ ranking: ["C", "B", "A"] })),
      ...Array.from({ length: 2 }, () => ({ ranking: ["D", "C"] })),
    ];
    const r = countStv({ seats: 2, ballots, candidateOrder: ["A", "B", "C", "D"] });
    expect(r.elected).toHaveLength(2);
    expect(r.elected[0]).toBe("A");
    expect(r.elected).toContain("B");
  });

  it("is deterministic on identical input", () => {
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
    expect(countStv(input)).toEqual(countStv(input));
  });

  it("DEF-012: exact-quota election does not leak full ballot weights", () => {
    // 3 ballots, 1 seat → Droop quota = floor(3/2)+1 = 2
    // A has exactly 2 first prefs
    const r = countStv({
      seats: 1,
      ballots: [
        { ranking: ["A", "B"] },
        { ranking: ["A", "B"] },
        { ranking: ["B", "A"] },
      ],
      candidateOrder: ["A", "B"],
    });
    expect(r.quota).toBe(2);
    expect(r.elected).toEqual(["A"]);
    expect(r.finalTallies.A).toBe(2);
    // B must not inherit both A ballots at full weight after exact-quota elect
    const electRound = r.rounds.find((x) => x.type === "elect" && x.candidateId === "A");
    expect(electRound && electRound.type === "elect" && electRound.surplus).toBe(0);
  });
});
