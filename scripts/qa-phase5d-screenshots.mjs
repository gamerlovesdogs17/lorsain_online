#!/usr/bin/env node
/**
 * Phase 5D visual QA — desktop + mobile screenshots against a local BASE_URL.
 * Does not deploy production. Requires Next listening and DB migrated/seeded.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "qa", "phase5d", "screenshots");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "mobile-390", width: 390, height: 844 },
];

const ROUTES = [
  { slug: "home", path: "/" },
  { slug: "login", path: "/login" },
  { slug: "register", path: "/register" },
  { slug: "help", path: "/help" },
  { slug: "parties", path: "/parties" },
  { slug: "assembly", path: "/assembly" },
  { slug: "bills", path: "/assembly/bills" },
  { slug: "elections", path: "/elections" },
  { slug: "polling", path: "/elections/polling" },
  { slug: "executive", path: "/executive" },
  { slug: "cabinet", path: "/executive/cabinet" },
  { slug: "laws", path: "/laws" },
  { slug: "constitution", path: "/constitution" },
  { slug: "issues", path: "/issues" },
  { slug: "statistics", path: "/statistics" },
  { slug: "history", path: "/history" },
];

function ensureDir(d) {
  fs.mkdirSync(d, { recursive: true });
}

async function main() {
  ensureDir(outDir);
  const browser = await chromium.launch({ headless: true });
  const report = {
    capturedAt: new Date().toISOString(),
    base: BASE,
    screenshots: [],
    failures: [],
  };

  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    for (const route of ROUTES) {
      const url = `${BASE}${route.path}`;
      const file = `${vp.name}__${route.slug}.png`;
      try {
        await page.goto(url, { waitUntil: "networkidle", timeout: 90_000 });
        await page.waitForTimeout(400);
        await page.screenshot({
          path: path.join(outDir, file),
          fullPage: true,
        });
        report.screenshots.push({ viewport: vp.name, route: route.path, file });
        console.log("ok", file);
      } catch (err) {
        report.failures.push({ viewport: vp.name, route: route.path, error: String(err) });
        console.error("fail", file, err);
      }
    }
    await context.close();
  }

  await browser.close();
  fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
  console.log(`Wrote ${report.screenshots.length} screenshots; ${report.failures.length} failures`);
  if (report.failures.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
