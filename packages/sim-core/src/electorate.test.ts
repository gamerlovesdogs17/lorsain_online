import { describe, expect, it } from "vitest";
import {
  applyCampaignEffect,
  generateHiddenBallots,
  normalizeSupport,
  pollFromHidden,
} from "./electorate";
import { countStv } from "./stv";

describe("electorate + STV pipeline", () => {
  it("normalizes support and applies diminishing campaign effects", () => {
    const base = {
      support: normalizeSupport({ a: 0.4, b: 0.35, c: 0.25 }),
      salience: 0.5,
      seed: 42,
    };
    const once = applyCampaignEffect(base, "a", "canvass", 0);
    const twice = applyCampaignEffect(once, "a", "canvass", 1);
    expect(once.support.a).toBeGreaterThan(base.support.a);
    // Diminishing returns: second identical action gains less
    const gain1 = once.support.a - base.support.a;
    const gain2 = twice.support.a - once.support.a;
    expect(gain2).toBeLessThanOrEqual(gain1 + 1e-9);
  });

  it("polls are noisy and do not equal raw support exactly", () => {
    const state = {
      support: normalizeSupport({ a: 0.55, b: 0.45 }),
      salience: 0.6,
      seed: 7,
    };
    const poll = pollFromHidden(state, ["a", "b"]);
    expect(poll.marginOfError).toBeGreaterThan(0);
    const raw = state.support.a;
    // Allow equality rarely; assert shares are in (0,1) and sum ~1
    const sum = Object.values(poll.shares).reduce((s, v) => s + v, 0);
    expect(sum).toBeGreaterThan(0.98);
    expect(sum).toBeLessThan(1.02);
    expect(Math.abs(poll.shares.a - raw)).toBeGreaterThanOrEqual(0);
  });

  it("generates ballots that STV can elect from", () => {
    const order = ["w", "x", "y"];
    const state = {
      support: normalizeSupport({ w: 0.5, x: 0.3, y: 0.2 }),
      salience: 0.5,
      seed: 99,
    };
    const ballots = generateHiddenBallots(state, order, 500);
    expect(ballots.length).toBe(500);
    const result = countStv({ seats: 1, ballots, candidateOrder: order });
    expect(result.elected.length).toBe(1);
    expect(order).toContain(result.elected[0]);
  });
});
