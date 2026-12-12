#!/usr/bin/env node
/** Final Phase 1 visual QA at required viewports. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3011";
const outDir = path.join(root, "docs", "qa", "phase1", "final");
fs.mkdirSync(outDir, { recursive: true });

const VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "834x1194", width: 834, height: 1194 },
  { name: "390x844", width: 390, height: 844 },
  { name: "360x800", width: 360, height: 800 },
];

const ROUTES = [
  ["home", "/"],
  ["login", "/login"],
  ["register", "/register"],
  ["verify-email", "/verify-email"],
  ["assembly", "/assembly"],
  ["elections", "/elections"],
  ["npc", "/politicians/sera-vollen"],
];

async function main() {
  const browser = await chromium.launch({ headless: true });
  const index = [];

  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();
    for (const [name, route] of ROUTES) {
      const label = `${name}-${vp.name}`;
      try {
        await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 60_000 });
        await page.waitForTimeout(250);
        if (name === "elections") {
          const tab = page.getByRole("tab", { name: /Constituencies/i });
          if ((await tab.count()) > 0) {
            await tab.click();
            await page.waitForTimeout(200);
          }
        }
        const file = path.join(outDir, `${label}.png`);
        await page.screenshot({ path: file, fullPage: true });
        index.push({ label, ok: true, file: path.relative(root, file) });
        console.log("✓", label);
      } catch (err) {
        index.push({ label, ok: false, error: String(err) });
        console.error("✗", label, err.message);
      }
    }
    if (vp.width <= 767) {
      await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
      const toggle = page.locator(".lo-nav-toggle");
      if (await toggle.isVisible().catch(() => false)) {
        await toggle.click();
        await page.waitForTimeout(250);
        const file = path.join(outDir, `nav-open-${vp.name}.png`);
        await page.screenshot({ path: file, fullPage: true });
        index.push({ label: `nav-open-${vp.name}`, ok: true, file: path.relative(root, file) });
        console.log("✓", `nav-open-${vp.name}`);
      }
    }
    await ctx.close();
  }

  // Copy key E2E interaction screens into final set
  const e2e = path.join(root, "docs", "qa", "phase1", "e2e");
  for (const f of [
    "alice-with-portrait.png",
    "bob-views-alice.png",
    "alice-default-restored.png",
    "npc-sera.png",
    "elections-map.png",
  ]) {
    const src = path.join(e2e, f);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(outDir, `e2e-${f}`));
      index.push({ label: `e2e-${f}`, ok: true, file: path.relative(root, path.join(outDir, `e2e-${f}`)) });
    }
  }

  fs.writeFileSync(path.join(outDir, "index.json"), JSON.stringify({ base: BASE, at: new Date().toISOString(), screenshots: index }, null, 2));
  await browser.close();
  console.log(`Wrote ${index.filter((i) => i.ok).length}/${index.length} → ${outDir}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
