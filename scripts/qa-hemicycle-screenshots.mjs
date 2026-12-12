#!/usr/bin/env node
/** Desktop + mobile Assembly chamber screenshots for Phase 5B.1 visual QA. */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3010";
const outDir = path.join(root, "docs", "qa", "phase5b1");
fs.mkdirSync(outDir, { recursive: true });

const viewports = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
const manifest = [];

const routes = [
  { path: "/assembly", prefix: "assembly-chamber" },
  { path: "/statistics", prefix: "statistics" },
];

for (const route of routes) {
  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(`${BASE}${route.path}`, { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForTimeout(700);
    const file = path.join(outDir, `${route.prefix}-${vp.name}.png`);
    await page.screenshot({ path: file, fullPage: true });
    const hasDais = await page.locator("text=Speaker").count();
    const hasGdp = await page.locator("text=Gross domestic product").count();
    const hasDirectory = await page.locator("text=Membership directory").count();
    manifest.push({
      route: route.path,
      viewport: vp.name,
      file: path.relative(root, file).replaceAll("\\", "/"),
      speakerDaisPresent: hasDais > 0,
      membershipDirectoryPresent: hasDirectory > 0,
      gdpLabelPresent: hasGdp > 0,
    });
    console.log(
      `${route.path}@${vp.name} dais=${hasDais} directory=${hasDirectory} gdp=${hasGdp}`,
    );
  }
}

fs.writeFileSync(
  path.join(outDir, "hemicycle-manifest.json"),
  JSON.stringify({ generatedAt: new Date().toISOString(), base: BASE, manifest }, null, 2),
);
await browser.close();
console.log("Wrote", outDir);
