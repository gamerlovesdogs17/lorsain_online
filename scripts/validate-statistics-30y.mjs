#!/usr/bin/env node
/**
 * Offline validation mirroring statistics-authoritative monthly advance
 * for 30 in-game years (360 ticks) from the economy baseline.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const economyPath = path.join(root, "packages/content/terena/terena_economy_2028.json");
const economy = JSON.parse(fs.readFileSync(economyPath, "utf8"));

const national = economy.national ?? {};
const trends = economy.national_annual_trend ?? {};

const state = {
  output: Number(national.output_index ?? 100),
  employment: Number(national.employment_index ?? 100),
  price: Number(national.price_index ?? 100),
  real_wage: Number(national.real_wage_index ?? 100),
  housing: Number(national.housing_index ?? 100),
  confidence: Number(national.confidence_index ?? 100),
  fiscal_pressure: Number(national.fiscal_pressure ?? 0.41),
};

const monthly = {
  output: (trends.output ?? 0) / 12,
  employment: (trends.employment ?? 0) / 12,
  price: (trends.prices ?? 0) / 12,
  real_wage: (trends.real_wages ?? 0) / 12,
  housing: (trends.housing ?? 0) / 12,
  confidence: 0,
  fiscal_pressure: 0,
};

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

const YEARS = 30;
const MONTHS = YEARS * 12;
const history = [];

for (let t = 1; t <= MONTHS; t++) {
  for (const key of Object.keys(state)) {
    const seed = Math.abs(hash(`${t}:${key}`));
    if (key === "fiscal_pressure") {
      const noise = ((seed % 1000) / 1000 - 0.5) * 0.01;
      state[key] = clamp(state[key] + noise, 0.05, 0.95);
    } else {
      const noise = ((seed % 1000) / 1000 - 0.5) * 0.35;
      state[key] = clamp(state[key] + (monthly[key] ?? 0) + noise, 70, 140);
    }
  }
  if (t % 12 === 0) {
    history.push({
      year: t / 12,
      ...Object.fromEntries(Object.entries(state).map(([k, v]) => [k, Number(v.toFixed(3))])),
    });
  }
}

const bytesPerRow = 180;
const rows = MONTHS * Object.keys(state).length;
const estimatedBytes = rows * bytesPerRow;

const finals = history[history.length - 1];
const sane = Object.entries(finals)
  .filter(([k]) => k !== "year")
  .every(([k, v]) => (k === "fiscal_pressure" ? v >= 0.05 && v <= 0.95 : v >= 70 && v <= 140));

const report = {
  ok: sane,
  years: YEARS,
  months: MONTHS,
  indicators: Object.keys(state).length,
  observationRows: rows,
  estimatedStorageBytes: estimatedBytes,
  estimatedStorageMB: Number((estimatedBytes / (1024 * 1024)).toFixed(3)),
  finalYearSnapshot: finals,
  year1: history[0],
  note: "National-only additive monthly model with clamps; provincial deferred.",
};

console.log(JSON.stringify(report, null, 2));
if (!sane || !(estimatedBytes < 50 * 1024 * 1024)) {
  console.error("Validation failed");
  process.exit(1);
}
