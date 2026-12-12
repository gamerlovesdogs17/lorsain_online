import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import economyBaseline from "@lorsain/content/economy/terena-2028";
import {
  economyRuntimeFromScenario,
  loadCanonicalEconomyScenario,
} from "@lorsain/sim-core/economy";
import {
  buildCalibratedHistoryMonths,
  indexPathGrowthRates,
  projectNationalBackward,
} from "./scenario-history-calibration";
import { blendHistoryTowardTerminal } from "./statistics-authoritative";

describe("scenario-history diagnostics artifact", () => {
  it("writes comparative calibration diagnostics", () => {
    const scen = loadCanonicalEconomyScenario(economyBaseline);
    const terminal = economyRuntimeFromScenario(scen);
    const early = projectNationalBackward(terminal.national, scen.nationalAnnualTrend, 36);
    const calibrated = buildCalibratedHistoryMonths({
      terminal,
      annualTrend: scen.nationalAnnualTrend,
      months: 36,
      seed: "diagnostics",
    });
    const outputPath = calibrated.map((m) => m.national.outputIndex);
    const growth = indexPathGrowthRates(calibrated.map((m) => m.national));
    const last = calibrated.at(-1)!.national;

    // Artificial drifted series + Phase 7 blend for comparison
    const drifted = outputPath.map((v, i) => ({ gameDate: `m${i + 1}`, value: v + i * 0.4 }));
    const blended = blendHistoryTowardTerminal(drifted, terminal.national.outputIndex, 6);

    expect(last.outputIndex).toBeCloseTo(terminal.national.outputIndex, 6);
    expect(Math.abs(last.outputIndex - terminal.national.outputIndex)).toBeLessThan(1e-6);

    const outDir = join(process.cwd(), "../../docs/qa/phase71");
    mkdirSync(outDir, { recursive: true });
    const payload = {
      method: "calibrated_runtime_trajectory_v2",
      earlyOutputIndex: early.outputIndex,
      terminalOutputIndex: terminal.national.outputIndex,
      calibratedFinalOutputIndex: last.outputIndex,
      remainingOutputDiscontinuity: Math.abs(last.outputIndex - terminal.national.outputIndex),
      calibratedOutputPath: outputPath,
      monthlyOutputGrowthPct: growth.map((g) => Number(g.output.toFixed(4))),
      phase7BlendFinalOnDriftedSeries: blended.at(-1)!.value,
      notes: [
        "Final calibrated month pins to terminal national indices.",
        "Indicators are derived from one runtime per month (coherent).",
        "Phase 7 blend shown only as comparative legacy behavior on a drifted series.",
      ],
    };
    writeFileSync(join(outDir, "stats-diagnostics.json"), JSON.stringify(payload, null, 2));
    writeFileSync(
      join(outDir, "stats-diagnostics.md"),
      `# Phase 7.1 statistical diagnostics\n\n` +
        `Method: calibrated runtime trajectory (v2)\n\n` +
        `- Early output index: ${early.outputIndex.toFixed(4)}\n` +
        `- Terminal output index: ${terminal.national.outputIndex.toFixed(4)}\n` +
        `- Calibrated final output index: ${last.outputIndex.toFixed(4)}\n` +
        `- Remaining discontinuity: ${payload.remainingOutputDiscontinuity}\n` +
        `- Max |monthly output growth|%: ${Math.max(...growth.map((g) => Math.abs(g.output))).toFixed(3)}\n`,
    );
  });
});
