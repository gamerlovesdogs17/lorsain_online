#!/usr/bin/env node
/**
 * Capture Phase 1 screenshots + measure compressed transfer sizes.
 * Requires: Playwright, Next on BASE_URL, Postgres seeded.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "qa", "phase1");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3010";

const VIEWPORTS = [
  { name: "desktop-1440x900", width: 1440, height: 900 },
  { name: "tablet-1024x768", width: 1024, height: 768 },
  { name: "tablet-834x1194", width: 834, height: 1194 },
  { name: "mobile-390x844", width: 390, height: 844 },
  { name: "mobile-360x800", width: 360, height: 800 },
];

const PUBLIC_ROUTES = ["/", "/login", "/register", "/assembly", "/elections"];

function ensureDir(d) {
  fs.mkdirSync(d, { recursive: true });
}

async function measurePage(page, url) {
  const responses = [];
  const onResponse = async (res) => {
    try {
      const req = res.request();
      const headers = res.headers();
      const len = headers["content-length"] ? Number(headers["content-length"]) : null;
      let bodyLen = len;
      if (bodyLen == null) {
        try {
          const buf = await res.body();
          bodyLen = buf.length;
        } catch {
          bodyLen = 0;
        }
      }
      responses.push({
        url: res.url(),
        status: res.status(),
        resourceType: req.resourceType(),
        encoded: len,
        body: bodyLen,
        fromCache: res.fromServiceWorker() || false,
      });
    } catch {
      /* ignore */
    }
  };
  page.on("response", onResponse);
  await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 });
  page.off("response", onResponse);

  const totalBody = responses.reduce((s, r) => s + (r.body || 0), 0);
  const byType = {};
  for (const r of responses) {
    byType[r.resourceType] = (byType[r.resourceType] ?? 0) + (r.body || 0);
  }
  return { url, requestCount: responses.length, totalBodyBytes: totalBody, byType, responses };
}

async function main() {
  ensureDir(outDir);
  const browser = await chromium.launch({ headless: true });
  const report = { capturedAt: new Date().toISOString(), base: BASE, screenshots: [], transfers: [] };

  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    for (const route of PUBLIC_ROUTES) {
      const label = `${route === "/" ? "home" : route.slice(1)}-${vp.name}`;
      const file = path.join(outDir, `${label}.png`);
      try {
        const metrics = await measurePage(page, BASE + route);
        await page.screenshot({ path: file, fullPage: true });
        report.screenshots.push({ label, file: path.relative(root, file), ok: true, viewport: vp.name });
        report.transfers.push({ label, ...metrics, viewport: vp.name });
        console.log(`✓ ${label} (${Math.round(metrics.totalBodyBytes / 1024)} KiB body, ${metrics.requestCount} req)`);
      } catch (err) {
        report.screenshots.push({ label, ok: false, error: String(err) });
        console.error(`✗ ${label}`, err.message);
      }
    }

    // Mobile nav open state
    if (vp.width <= 767) {
      try {
        await page.goto(BASE + "/", { waitUntil: "networkidle" });
        const toggle = page.locator(".lo-nav-toggle");
        if (await toggle.isVisible()) {
          await toggle.click();
          await page.waitForTimeout(300);
          const file = path.join(outDir, `home-nav-open-${vp.name}.png`);
          await page.screenshot({ path: file, fullPage: true });
          report.screenshots.push({ label: `home-nav-open-${vp.name}`, file: path.relative(root, file), ok: true });
          console.log(`✓ home-nav-open-${vp.name}`);
        }
      } catch (err) {
        console.error("nav open failed", err.message);
      }
    }

    await context.close();
  }

  // Warm-cache navigation sample (desktop)
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    const warm = await measurePage(page, BASE + "/assembly");
    report.transfers.push({ label: "warm-nav-assembly", ...warm, viewport: "desktop-1440x900" });
    console.log(`✓ warm assembly transfer ${Math.round(warm.totalBodyBytes / 1024)} KiB`);
    await context.close();
  }

  // NPC profile if reachable
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    try {
      await page.goto(BASE + "/politicians/sera-vollen", { waitUntil: "networkidle" });
      const file = path.join(outDir, "npc-sera-vollen-desktop-1440x900.png");
      await page.screenshot({ path: file, fullPage: true });
      report.screenshots.push({ label: "npc-sera-vollen", file: path.relative(root, file), ok: true });
      console.log("✓ npc profile");
    } catch (err) {
      console.error("npc profile", err.message);
    }
    await context.close();
  }

  fs.writeFileSync(path.join(outDir, "qa-report.json"), JSON.stringify(report, null, 2));
  await browser.close();
  console.log(`\nWrote ${report.screenshots.length} screenshots → ${outDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
