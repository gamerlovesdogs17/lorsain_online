import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE || "http://127.0.0.1:3011";
const OUT = path.resolve("docs/phase10/visual-evidence/after-production-build");
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });

const failedCss = [];
page.on("response", (res) => {
  const u = res.url();
  if (u.includes(".css") && !res.ok()) failedCss.push({ status: res.status(), u });
});

await page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 90000 });
await page.waitForTimeout(400);

const smoke = await page.evaluate(() => {
  const nav = document.querySelector(".lo-nav-links");
  const toggle = document.querySelector(".lo-nav-toggle");
  const main = document.querySelector(".lo-main");
  const n = nav ? getComputedStyle(nav) : null;
  const t = toggle ? getComputedStyle(toggle) : null;
  const m = main ? getComputedStyle(main) : null;
  return {
    heading: document.querySelector("h1")?.textContent?.trim() ?? null,
    navDisplay: n?.display ?? null,
    toggleDisplay: t?.display ?? null,
    mainPad: m?.paddingLeft ?? null,
    unparsableInDom: [...document.styleSheets].some((s) => {
      try {
        return [...(s.cssRules || [])].some((r) => String(r.cssText).includes("unparsable"));
      } catch {
        return false;
      }
    }),
  };
});

if (smoke.navDisplay !== "flex") throw new Error(`navDisplay=${smoke.navDisplay}`);
if (smoke.toggleDisplay !== "none") throw new Error(`toggleDisplay=${smoke.toggleDisplay}`);
if (failedCss.length) throw new Error(`css failures ${JSON.stringify(failedCss)}`);

await page.screenshot({ path: path.join(OUT, "01-homepage-desktop-light.png"), fullPage: false });
console.log("smoke ok", smoke);

const routes = [
  ["02-news-desktop-light", "/news"],
  ["03-assembly-desktop-light", "/assembly"],
  ["04-directory-desktop-light", "/politicians"],
  ["05-cabinet-desktop-light", "/executive/cabinet"],
  ["06-finance-desktop-light", "/executive/ministry/finance"],
];
for (const [name, route] of routes) {
  await page.goto(BASE + route, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(500);
  const navOk = await page.evaluate(() => getComputedStyle(document.querySelector(".lo-nav-links")).display);
  if (navOk !== "flex") throw new Error(`${route} navDisplay=${navOk}`);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
  console.log("shot", name);
}

await browser.close();
console.log("done", OUT);
