import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:3011";
const PASS = "Phase10-Auth-pass-32chars!!";
const OUT = path.resolve("docs/phase10/visual-evidence/after-production-build");
const FB = path.resolve("docs/phase10/visual-evidence/action-feedback");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(FB, { recursive: true });

async function login(page, email) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PASS);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(800);
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });

await login(page, "p10-a-p10auth@example.local");
await page.goto(`${BASE}/agenda`, { waitUntil: "networkidle" });
await page.waitForTimeout(800);
const skip = page.getByRole("button", { name: /Skip/i });
if (await skip.count()) await skip.first().click();
await page.waitForTimeout(400);

const smoke = await page.evaluate(() => ({
  nav: getComputedStyle(document.querySelector(".lo-nav-links")).display,
  h: document.querySelector("h1,h2")?.textContent?.trim(),
}));
if (smoke.nav !== "flex") throw new Error(`unstyled agenda nav=${smoke.nav}`);

await page.screenshot({ path: path.join(OUT, "10-agenda-unelected-desktop-light.png"), fullPage: false });
await page.screenshot({ path: path.join(OUT, "10-agenda-unelected-desktop-light-full.png"), fullPage: true });

// organize feedback
await page.getByText(/Build standing between elections/i).first().scrollIntoViewIfNeeded();
await page.screenshot({ path: path.join(FB, "01-organize-before.png"), fullPage: false });
const before = await page.locator(".lo-desk-stat").allInnerTexts();
console.log("before stats", before);
const btn = page.locator("section#organize, section.lo-card").filter({ hasText: /Build standing/i }).getByRole("button", { name: /Constituency outreach/i }).first();
await btn.click();
await page.waitForTimeout(2000);
const status = await page.locator("#organize [role=status], section#organize p[role=status], .lo-card [role=status]").allInnerTexts();
console.log("feedback", status);
await page.screenshot({ path: path.join(FB, "02-organize-after.png"), fullPage: false });
await page.screenshot({ path: path.join(FB, "02-organize-after-full.png"), fullPage: true });

// mobile agenda
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
const m = await mobile.newPage();
await login(m, "p10-a-p10auth@example.local");
await m.goto(`${BASE}/agenda`, { waitUntil: "networkidle" });
await m.waitForTimeout(700);
const skip2 = m.getByRole("button", { name: /Skip/i });
if (await skip2.count()) await skip2.first().click();
await m.screenshot({ path: path.join(OUT, "10-agenda-unelected-mobile-light.png"), fullPage: true });
await mobile.close();

await browser.close();
console.log("done");
