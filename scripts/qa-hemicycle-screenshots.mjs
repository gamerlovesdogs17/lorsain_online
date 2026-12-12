#!/usr/bin/env node
/** Desktop + mobile Assembly chamber screenshots after hemicycle visual correction. */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3010";
const outDir = path.join(root, "docs", "qa", "phase2", "final", "screenshots");
fs.mkdirSync(outDir, { recursive: true });

const viewports = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
const manifest = [];

for (const vp of viewports) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await page.goto(`${BASE}/assembly`, { waitUntil: "networkidle", timeout: 60_000 });
  await page.waitForTimeout(500);
  const file = path.join(outDir, `assembly-chamber-${vp.name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  const hasCenterLabel = await page.locator("text=Assembly seats").count();
  const hasDais = await page.locator("text=Speaker").count();
  manifest.push({
    route: "/assembly",
    viewport: vp.name,
    file: path.relative(root, file).replaceAll("\\", "/"),
    centerSeatLabelPresent: hasCenterLabel > 0,
    speakerDaisPresent: hasDais > 0,
  });
  console.log(`assembly@${vp.name} centerLabel=${hasCenterLabel} dais=${hasDais}`);
}

fs.writeFileSync(
  path.join(outDir, "..", "hemicycle-correction-manifest.json"),
  JSON.stringify({ generatedAt: new Date().toISOString(), manifest }, null, 2),
);
await browser.close();
console.log("Wrote", outDir);
