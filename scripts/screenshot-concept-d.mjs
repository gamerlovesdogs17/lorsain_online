import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "docs", "qa", "concept-d");
fs.mkdirSync(outDir, { recursive: true });

const viewports = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 1024, height: 768 },
  { name: "tablet-portrait", width: 834, height: 1194 },
  { name: "mobile", width: 390, height: 844 },
];

const screens = [
  "index",
  "assembly",
  "profile",
  "party",
  "elections",
  "messages",
  "create",
];

const browser = await chromium.launch();

for (const vp of viewports) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
  for (const screen of screens) {
    const file = path.join(root, "prototypes", "concept-d", `${screen}.html`);
    const url = pathToFileURL(file).href;
    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => {
      const w = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
      return { scrollW: w, clientW: document.documentElement.clientWidth, overflow: w > document.documentElement.clientWidth + 1 };
    });
    const shot = path.join(outDir, `${screen}-${vp.name}.png`);
    await page.screenshot({ path: shot, fullPage: true });
    console.log(`${screen}@${vp.name}: ${shot} overflow=${overflow.overflow} scrollW=${overflow.scrollW}`);
  }
  await page.close();
}

await browser.close();
console.log(`Screenshots written to ${outDir}`);
