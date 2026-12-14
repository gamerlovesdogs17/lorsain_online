/**
 * Capture original AHD baseline screenshots (Milestone R1).
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3000";
const OUT = path.resolve("docs/rebase/evidence/ahd-baseline");
fs.mkdirSync(OUT, { recursive: true });
const rev = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });

async function shot(name, url) {
  await page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForTimeout(1200);
  const fp = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: fp, fullPage: true });
  console.log("shot", name, page.url());
}

for (const [name, url] of [
  ["01-landing", "/"],
  ["02-login", "/login"],
  ["03-register", "/register"],
  ["04-contests", "/contests"],
  ["05-changelog", "/changelog"],
]) {
  try {
    await shot(name, url);
  } catch (e) {
    console.error("fail", name, e.message);
  }
}

// mobile landing
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
const m = await mobile.newPage();
await m.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 120000 });
await m.waitForTimeout(1000);
await m.screenshot({ path: path.join(OUT, "01-landing-mobile.png"), fullPage: true });
await mobile.close();

fs.writeFileSync(
  path.join(OUT, "MANIFEST.md"),
  `# AHD baseline screenshots\n\n- Git: \`${rev}\`\n- Base: ${BASE}\n- Preset DB: lorsain-2-vacant / 2027-default\n- Mode: vacant bootstrap (historical full bootstrap aborted)\n- Captured: ${new Date().toISOString()}\n`,
);

await browser.close();
console.log("done", OUT);
