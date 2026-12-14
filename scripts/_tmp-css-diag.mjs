import fs from "node:fs";
import { chromium } from "playwright";

for (const f of [
  "apps/web/src/styles/shell.css",
  "apps/web/src/styles/design-tokens.css",
  "apps/web/src/styles/concept-e.css",
]) {
  const c = fs.readFileSync(f, "utf8");
  const open = (c.match(/\{/g) || []).length;
  const close = (c.match(/\}/g) || []).length;
  console.log(f, "bytes", c.length, "braces", open, close, "delta", open - close);
}

const BASE = process.env.BASE || "http://127.0.0.1:3010";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });

const failed = [];
page.on("response", (res) => {
  const u = res.url();
  if (/\.css(\?|$)/.test(u) || u.includes("/_next/static/css/")) {
    console.log("css", res.status(), u.slice(0, 120));
    if (!res.ok()) failed.push({ status: res.status(), u });
  }
});
page.on("console", (msg) => {
  if (msg.type() === "error") console.log("console-error", msg.text().slice(0, 200));
});

await page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 90000 });
await page.waitForTimeout(500);

const diag = await page.evaluate(() => {
  const navLinks = document.querySelector(".lo-nav-links");
  const toggle = document.querySelector(".lo-nav-toggle");
  const main = document.querySelector(".lo-main");
  const btn = document.querySelector(".lo-btn");
  const cs = (el) => (el ? getComputedStyle(el) : null);
  const n = cs(navLinks);
  const t = cs(toggle);
  const m = cs(main);
  const b = cs(btn);
  const sheets = [...document.styleSheets].map((s) => ({
    href: s.href,
    rules: (() => {
      try {
        return s.cssRules?.length ?? null;
      } catch {
        return "blocked";
      }
    })(),
  }));
  return {
    sheets,
    navDisplay: n?.display,
    navFlexDirection: n?.flexDirection,
    toggleDisplay: t?.display,
    mainPadding: m?.paddingLeft,
    btnBg: b?.backgroundColor,
    btnRadius: b?.borderRadius,
    bodyFont: getComputedStyle(document.body).fontFamily,
    hasNavLinks: !!navLinks,
    stylesheetCount: document.styleSheets.length,
  };
});

console.log(JSON.stringify({ diag, failed }, null, 2));
await page.screenshot({
  path: "docs/phase10/visual-evidence/diag-homepage-networkidle.png",
  fullPage: false,
});
await browser.close();
console.log("wrote diag screenshot");
