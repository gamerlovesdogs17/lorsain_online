#!/usr/bin/env node
/**
 * Phase 4 visual QA screenshots — Concept D routes + onboarding/elections.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.BASE_URL ?? process.env.E2E_BASE_URL ?? "http://127.0.0.1:3011";
const outDir = path.join(root, "docs/qa/phase4/screenshots");
fs.mkdirSync(outDir, { recursive: true });

const viewports = [
  { key: "mobile", width: 390, height: 844 },
  { key: "tablet", width: 834, height: 1194 },
  { key: "laptop", width: 1024, height: 768 },
  { key: "desktop", width: 1440, height: 900 },
];

const routes = [
  { key: "create", path: "/create" },
  { key: "agenda", path: "/agenda" },
  { key: "elections", path: "/elections" },
  { key: "messages", path: "/messages" },
  { key: "executive", path: "/executive" },
  { key: "cabinet", path: "/executive/cabinet" },
  { key: "ministry-finance", path: "/executive/ministry/finance" },
  { key: "assembly", path: "/assembly" },
  { key: "login", path: "/login" },
];

async function main() {
  const browser = await chromium.launch({ headless: true });
  const results = [];

  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
    });
    const page = await context.newPage();
    for (const route of routes) {
      try {
        const res = await page.goto(BASE + route.path, {
          waitUntil: "domcontentloaded",
          timeout: 60_000,
        });
        await page.waitForTimeout(350);
        const file = path.join(outDir, `${route.key}-${vp.key}.png`);
        await page.screenshot({ path: file, fullPage: true });
        results.push({
          key: route.key,
          viewport: vp.key,
          status: res?.status() ?? 0,
          file,
          ok: (res?.status() ?? 500) < 500,
        });
        console.log(`${vp.key} ${route.key}: ${res?.status()}`);
      } catch (err) {
        results.push({
          key: route.key,
          viewport: vp.key,
          ok: false,
          error: String(err.message ?? err),
        });
        console.error(vp.key, route.key, err.message);
      }
    }
    await context.close();
  }

  const index = {
    base: BASE,
    capturedAt: new Date().toISOString(),
    results,
    passed: results.every((r) => r.ok),
  };
  fs.writeFileSync(path.join(outDir, "index.json"), JSON.stringify(index, null, 2));
  await browser.close();
  console.log(index.passed ? "PASS phase4 screenshots" : "FAIL phase4 screenshots");
  process.exit(index.passed ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
