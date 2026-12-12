/**
 * Phase 7.1 — comparative statistical diagnostics for calibrated history.
 * Writes JSON + markdown under docs/qa/phase71/.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createDb } from "@lorsain/db";
import { statisticObservations, worldState } from "@lorsain/db/schema";
import { and, asc, eq } from "drizzle-orm";
import {
  buildCalibratedHistoryMonths,
  indexPathGrowthRates,
  projectNationalBackward,
} from "../packages/db/src/services/scenario-history-calibration.ts";
import {
  blendHistoryTowardTerminal,
  ensureBaselineStatistics,
} from "../packages/db/src/services/statistics-authoritative.ts";
import economyBaseline from "@lorsain/content/economy/terena-2028";
import {
  economyRuntimeFromScenario,
  loadCanonicalEconomyScenario,
  parseEconomyRuntime,
} from "@lorsain/sim-core/economy";

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, "..", "docs", "qa", "phase71");
mkdirSync(outDir, { recursive: true });

function spark(values, w = 56) {
  if (!values.length) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1e-9, max - min);
  const chars = "▁▂▃▄▅▆▇█";
  return values
    .map((v) => chars[Math.min(chars.length - 1, Math.floor(((v - min) / span) * (chars.length - 1)))])
    .join("");
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL required");
    process.exit(1);
  }
  const db = createDb(url);
  await ensureBaselineStatistics(db);

  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) throw new Error("no world_state");
  const meta = ws.metadata && typeof ws.metadata === "object" ? ws.metadata : {};
  const parsed = parseEconomyRuntime(meta.economyRuntime);
  const scen = loadCanonicalEconomyScenario(economyBaseline);
  const terminal =
    typeof parsed === "string" ? economyRuntimeFromScenario(scen) : parsed;

  const calibrated = buildCalibratedHistoryMonths({
    terminal,
    annualTrend: scen.nationalAnnualTrend,
    months: 36,
    seed: String(ws.id),
    policyState: meta.policyState ?? {},
  });

  const early = projectNationalBackward(terminal.national, scen.nationalAnnualTrend, 36);
  const outputPath = calibrated.map((m) => m.national.outputIndex);
  const growth = indexPathGrowthRates(calibrated.map((m) => m.national));

  // Legacy blend comparison on a synthetic drifted series
  const drifted = outputPath.map((v, i) => v * (1 + 0.002 * i));
  const blendPoints = drifted.map((value, i) => ({
    gameDate: `m${i}`,
    value,
  }));
  const blended = blendHistoryTowardTerminal(blendPoints, terminal.national.outputIndex, 6);

  const stored = await db
    .select()
    .from(statisticObservations)
    .where(
      and(
        eq(statisticObservations.source, "scenario_history"),
        eq(statisticObservations.indicator, "gdp_growth"),
        eq(statisticObservations.geographyLevel, "national"),
      ),
    )
    .orderBy(asc(statisticObservations.gameDate));

  const baseline = await db
    .select()
    .from(statisticObservations)
    .where(
      and(
        eq(statisticObservations.source, "canonical_baseline"),
        eq(statisticObservations.indicator, "gdp_growth"),
        eq(statisticObservations.geographyLevel, "national"),
      ),
    )
    .limit(1);

  const lastHist = stored.at(-1);
  const baseVal = baseline[0] ? Number(baseline[0].value) : null;
  const lastVal = lastHist ? Number(lastHist.value) : null;
  const discontinuity = baseVal != null && lastVal != null ? Math.abs(baseVal - lastVal) : null;

  const report = {
    generatedAt: new Date().toISOString(),
    gameDate: ws.gameDate,
    calibrationVersion: meta.scenarioHistoryCalibrationVersion ?? null,
    earlyOutputIndex: early.outputIndex,
    terminalOutputIndex: terminal.national.outputIndex,
    calibratedOutputSpark: spark(outputPath),
    calibratedOutputPath: outputPath,
    monthlyOutputGrowthPct: growth.map((g) => Number(g.output.toFixed(4))),
    blendComparisonFinal: blended.at(-1)?.value ?? null,
    storedGdpGrowthPoints: stored.map((r) => ({
      gameDate: r.gameDate,
      value: Number(r.value),
    })),
    playableBaselineGdpGrowth: baseVal,
    remainingDiscontinuityGdpGrowth: discontinuity,
    notes: [
      "Calibrated history derives all indicators from one runtime trajectory.",
      "Final pre-start month pins to playable terminal national indices.",
      "simulation / canonical_baseline rows are never rewritten by calibration.",
    ],
  };

  writeFileSync(join(outDir, "stats-diagnostics.json"), JSON.stringify(report, null, 2));

  const md = `# Phase 7.1 statistical diagnostics

Generated: ${report.generatedAt}

## Method

Calibrated deterministic trajectory from trend-projected early indices toward the authoritative playable terminal runtime. Cyclical residuals damp to zero; the final history month pins to the terminal national indices. All indicators for a month are derived from the same runtime.

## Output index path

\`${report.calibratedOutputSpark}\`

- Early projected output index: **${report.earlyOutputIndex.toFixed(3)}**
- Terminal (playable) output index: **${report.terminalOutputIndex.toFixed(3)}**
- Stored scenario_history gdp_growth points: **${stored.length}**
- Playable baseline gdp_growth: **${baseVal ?? "n/a"}**
- |last history − baseline| gdp_growth: **${discontinuity ?? "n/a"}**

## Monthly output index growth (%)

${growth.map((g, i) => `- m${i + 1}: ${g.output.toFixed(3)}`).join("\n")}

## Protection

- Does not modify \`simulation\` observations
- Does not alter playable economyRuntime merely for chart cosmetics
- Idempotent via \`scenarioHistoryCalibrationVersion\`
`;

  writeFileSync(join(outDir, "stats-diagnostics.md"), md);
  console.log("Wrote", join(outDir, "stats-diagnostics.json"));
  console.log("Discontinuity gdp_growth:", discontinuity);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
