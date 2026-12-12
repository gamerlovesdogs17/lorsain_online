import { describe, expect, it } from "vitest";
import {
  buildCalibratedHistoryMonths,
  calibratedNationalAtProgress,
  indexPathGrowthRates,
  projectNationalBackward,
} from "./scenario-history-calibration";
import { emptyEconomyRuntime } from "@lorsain/sim-core/economy";

const trend = {
  output: 0.018,
  employment: 0.006,
  prices: 0.022,
  realWages: 0.01,
  housing: 0.015,
};

describe("scenario-history-calibration", () => {
  it("projects early indices below terminal when trends are positive index-points", () => {
    const terminal = emptyEconomyRuntime().national;
    const early = projectNationalBackward(terminal, trend, 36);
    expect(early.outputIndex).toBeCloseTo(terminal.outputIndex - trend.output * 3, 6);
    expect(early.priceIndex).toBeCloseTo(terminal.priceIndex - trend.prices * 3, 6);
    expect(early.outputIndex).toBeLessThan(terminal.outputIndex);
  });

  it("terminates exactly at the playable baseline national indices", () => {
    const terminal = emptyEconomyRuntime();
    terminal.national.outputIndex = 100;
    terminal.national.employmentIndex = 101;
    const months = buildCalibratedHistoryMonths({
      terminal,
      annualTrend: trend,
      months: 24,
      seed: "unit-test",
    });
    expect(months).toHaveLength(24);
    const last = months.at(-1)!.national;
    expect(last.outputIndex).toBeCloseTo(100, 6);
    expect(last.employmentIndex).toBeCloseTo(101, 6);
  });

  it("is deterministic for the same seed", () => {
    const terminal = emptyEconomyRuntime();
    const a = buildCalibratedHistoryMonths({
      terminal,
      annualTrend: trend,
      months: 12,
      seed: "same",
    });
    const b = buildCalibratedHistoryMonths({
      terminal,
      annualTrend: trend,
      months: 12,
      seed: "same",
    });
    expect(a.map((m) => m.national.outputIndex)).toEqual(b.map((m) => m.national.outputIndex));
  });

  it("produces coherent mid-path values between early and terminal", () => {
    const terminal = emptyEconomyRuntime().national;
    const early = projectNationalBackward(terminal, trend, 36);
    const mid = calibratedNationalAtProgress(early, terminal, 0.5, 0);
    expect(mid.outputIndex).toBeGreaterThan(early.outputIndex);
    expect(mid.outputIndex).toBeLessThan(terminal.outputIndex);
  });

  it("keeps month-to-month growth rates finite and moderate", () => {
    const terminal = emptyEconomyRuntime();
    const months = buildCalibratedHistoryMonths({
      terminal,
      annualTrend: trend,
      months: 36,
      seed: "growth",
    });
    const rates = indexPathGrowthRates(months.map((m) => m.national));
    for (const r of rates) {
      expect(Math.abs(r.output)).toBeLessThan(3);
      expect(Number.isFinite(r.output)).toBe(true);
    }
  });
});
