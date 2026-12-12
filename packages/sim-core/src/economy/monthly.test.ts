import { describe, expect, it } from "vitest";
import economyJson from "@lorsain/content/economy/terena-2028";
import { economyRuntimeFromScenario } from "./types.js";
import { loadCanonicalEconomyScenario } from "./scenario.js";
import { makeSeededRng, processEconomyMonth } from "./monthly.js";
import { INDEX_CEIL, INDEX_FLOOR } from "./policy.js";

describe("processEconomyMonth", () => {
  it("advances national and provincial indices deterministically", () => {
    const scenario = loadCanonicalEconomyScenario(economyJson);
    const a = economyRuntimeFromScenario(scenario);
    const b = economyRuntimeFromScenario(scenario);
    const stepA = processEconomyMonth({
      runtime: a,
      scenario,
      gameDate: "2028-02-01",
      rng: makeSeededRng("seed:1"),
      pendingPolicy: [],
    });
    const stepB = processEconomyMonth({
      runtime: b,
      scenario,
      gameDate: "2028-02-01",
      rng: makeSeededRng("seed:1"),
      pendingPolicy: [],
    });
    expect(stepA.runtime.national.outputIndex).toBe(stepB.runtime.national.outputIndex);
    expect(Object.keys(stepA.runtime.provinces).length).toBeGreaterThanOrEqual(20);
    expect(stepA.runtime.national.outputIndex).toBeGreaterThanOrEqual(INDEX_FLOOR);
    expect(stepA.runtime.national.outputIndex).toBeLessThanOrEqual(INDEX_CEIL);
  });
});
