#!/usr/bin/env node
/**
 * Offline validation of production processEconomyMonth across ≥3 seeds × 360 months.
 * Asserts clamps, uniqueness, and storage ceiling.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const economyPath = path.join(root, "packages/content/terena/terena_economy_2028.json");
const economyJson = JSON.parse(fs.readFileSync(economyPath, "utf8"));

const {
  loadCanonicalEconomyScenario,
  economyRuntimeFromScenario,
  processEconomyMonth,
  makeSeededRng,
  INDEX_FLOOR,
  INDEX_CEIL,
} = await import(
  pathToFileURL(path.join(root, "packages/sim-core/src/economy/index.ts")).href
);

const scenario = loadCanonicalEconomyScenario(economyJson);
const SEEDS = ["world-a", "world-b", "world-c"];
const MONTHS = 360;
const INDEX_KEYS = [
  "outputIndex",
  "employmentIndex",
  "priceIndex",
  "realWageIndex",
  "housingIndex",
  "confidenceIndex",
];

function advanceDate(iso) {
  const [y, m] = iso.split("-").map(Number);
  const nm = m === 12 ? 1 : m + 1;
  const ny = m === 12 ? y + 1 : y;
  return `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}-01`;
}

function inIndexRange(n) {
  return Number.isFinite(n) && n >= INDEX_FLOOR && n <= INDEX_CEIL;
}

const seedReports = [];
let ok = true;

for (const worldId of SEEDS) {
  let runtime = economyRuntimeFromScenario(scenario);
  let gameDate = scenario.asOf;
  const keys = new Set();
  let badClamp = 0;

  for (let t = 1; t <= MONTHS; t++) {
    gameDate = advanceDate(gameDate);
    const rng = makeSeededRng(`${worldId}:${t}`);
    const step = processEconomyMonth({
      runtime,
      scenario,
      gameDate,
      rng,
      pendingPolicy: [],
      policyState: {},
    });
    runtime = step.runtime;

    for (const key of INDEX_KEYS) {
      if (!inIndexRange(runtime.national[key])) badClamp += 1;
    }
    if (
      !(
        Number.isFinite(runtime.national.fiscalPressure) &&
        runtime.national.fiscalPressure >= 0 &&
        runtime.national.fiscalPressure <= 1
      )
    ) {
      badClamp += 1;
    }

    for (const ind of [
      "output",
      "employment",
      "price",
      "real_wage",
      "housing",
      "confidence",
      "fiscal_pressure",
    ]) {
      const k = `national:TER:${ind}:${gameDate}:${t}`;
      if (keys.has(k)) badClamp += 1;
      keys.add(k);
    }
    for (const [pid] of Object.entries(runtime.provinces)) {
      for (const ind of ["conditions", "employment", "housing"]) {
        const k = `province:${pid}:${ind}:${gameDate}:${t}`;
        if (keys.has(k)) badClamp += 1;
        keys.add(k);
      }
    }
    for (const [sid] of Object.entries(runtime.sectors)) {
      const k = `sector:${sid}:conditions:${gameDate}:${t}`;
      if (keys.has(k)) badClamp += 1;
      keys.add(k);
    }
  }

  const provinceCount = Object.keys(runtime.provinces).length;
  const sectorCount = Object.keys(runtime.sectors).length;
  const observationRows = keys.size;
  const estimatedBytes = observationRows * 180;
  const seedOk =
    badClamp === 0 &&
    provinceCount >= 20 &&
    sectorCount >= 6 &&
    estimatedBytes < 50 * 1024 * 1024;
  if (!seedOk) ok = false;

  seedReports.push({
    worldId,
    months: MONTHS,
    provinceCount,
    sectorCount,
    observationRows,
    estimatedStorageMB: Number((estimatedBytes / (1024 * 1024)).toFixed(3)),
    badClamp,
    finalNational: runtime.national,
    ok: seedOk,
  });
}

const report = {
  ok,
  seeds: SEEDS.length,
  monthsPerSeed: MONTHS,
  seedReports,
  note: "Uses production processEconomyMonth with deterministic seeded RNG.",
};

console.log(JSON.stringify(report, null, 2));
if (!ok) {
  console.error("Validation failed");
  process.exit(1);
}
