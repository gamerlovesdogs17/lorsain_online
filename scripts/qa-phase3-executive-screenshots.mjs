#!/usr/bin/env node
/**
 * Phase 3 executive visual QA screenshots (populated Concept D screens).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.BASE_URL ?? process.env.E2E_BASE_URL ?? "http://127.0.0.1:3010";
const outDir = path.join(root, "docs/qa/phase3/screenshots");
fs.mkdirSync(outDir, { recursive: true });

const routes = [
  { key: "executive-office", path: "/executive" },
  { key: "cabinet", path: "/executive/cabinet" },
  { key: "programme", path: "/executive/programme" },
  { key: "coalition", path: "/executive/coalition" },
  { key: "campaigns", path: "/executive/campaigns" },
  { key: "succession", path: "/executive/succession" },
  { key: "ministry-finance", path: "/executive/ministry/finance" },
  { key: "assembly-chamber", path: "/assembly" },
];

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const results = [];

  for (const route of routes) {
    try {
      const res = await page.goto(BASE + route.path, { waitUntil: "networkidle", timeout: 60_000 });
      await page.waitForTimeout(400);
      const file = path.join(outDir, `${route.key}-desktop.png`);
      await page.screenshot({ path: file, fullPage: true });
      results.push({
        key: route.key,
        status: res?.status() ?? 0,
        file,
        ok: (res?.status() ?? 500) < 400,
      });
      console.log(`${route.key}: ${res?.status()} → ${file}`);
    } catch (err) {
      results.push({ key: route.key, ok: false, error: String(err.message ?? err) });
      console.error(route.key, err.message);
    }
  }

  // Mobile sample
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of routes.slice(0, 3)) {
    try {
      await page.goto(BASE + route.path, { waitUntil: "networkidle", timeout: 60_000 });
      const file = path.join(outDir, `${route.key}-mobile.png`);
      await page.screenshot({ path: file, fullPage: true });
      console.log(`mobile ${route.key} → ${file}`);
    } catch (err) {
      console.error("mobile", route.key, err.message);
    }
  }

  fs.writeFileSync(path.join(outDir, "index.json"), JSON.stringify({ base: BASE, results }, null, 2));
  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(failed.length ? `FAIL ${failed.length}` : "PASS all desktop routes");
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
