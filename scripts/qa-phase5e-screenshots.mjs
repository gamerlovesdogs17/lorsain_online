#!/usr/bin/env node
/**
 * Phase 5E dual-theme screenshots (desktop + mobile).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "qa", "phase5e", "screenshots");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3010";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "mobile-390", width: 390, height: 844 },
];
const THEMES = ["light", "dark"];
const ROUTES = [
  { slug: "home", path: "/" },
  { slug: "login", path: "/login" },
  { slug: "register", path: "/register" },
  { slug: "elections", path: "/elections" },
  { slug: "polling", path: "/elections/polling" },
  { slug: "parties", path: "/parties" },
  { slug: "assembly", path: "/assembly" },
  { slug: "executive", path: "/executive" },
  { slug: "cabinet", path: "/executive/cabinet" },
  { slug: "issues", path: "/issues" },
  { slug: "statistics", path: "/statistics" },
  { slug: "history", path: "/history" },
  { slug: "constitution", path: "/constitution" },
  { slug: "help", path: "/help" },
];

fs.mkdirSync(outDir, { recursive: true });

async function main() {
  const browser = await chromium.launch({ headless: true });
  const report = { capturedAt: new Date().toISOString(), base: BASE, screenshots: [], failures: [] };

  for (const theme of THEMES) {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      });
      await context.addInitScript((t) => {
        try {
          localStorage.setItem("lorsain-theme", t);
        } catch {
          /* ignore */
        }
      }, theme);
      const page = await context.newPage();
      for (const route of ROUTES) {
        const file = `${theme}__${vp.name}__${route.slug}.png`;
        try {
          await page.goto(`${BASE}${route.path}`, { waitUntil: "networkidle", timeout: 90_000 });
          await page.waitForTimeout(350);
          await page.screenshot({ path: path.join(outDir, file), fullPage: true });
          report.screenshots.push({ theme, viewport: vp.name, route: route.path, file });
          console.log("ok", file);
        } catch (err) {
          report.failures.push({ file, error: String(err) });
          console.error("fail", file, err);
        }
      }
      await context.close();
    }
  }

  await browser.close();
  fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
  console.log(`Wrote ${report.screenshots.length}; failures ${report.failures.length}`);
  if (report.failures.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
