import { describe, expect, it } from "vitest";
import { chamberVotesComplete } from "../rules/chamberVotesComplete";

describe("chamberVotesComplete", () => {
  it("finishes only when every weighted seat has a valid vote", () => {
    const weights = new Map([
      ["a", 2],
      ["b", 1],
    ]);
    expect(chamberVotesComplete(weights, { a: "for", b: "against" })).toBe(true);
    expect(chamberVotesComplete(weights, { a: "for" })).toBe(false);
    expect(chamberVotesComplete(weights, { a: "for", b: "abstain" as never })).toBe(false);
  });

  it("ignores zero-weight seats and refuses an empty chamber", () => {
    const weights = new Map([
      ["a", 2],
      ["vacant", 0],
    ]);
    expect(chamberVotesComplete(weights, { a: "for" })).toBe(true);
    expect(chamberVotesComplete(new Map(), {})).toBe(false);
    expect(chamberVotesComplete(new Map([["a", 1]]), undefined)).toBe(false);
  });
});
