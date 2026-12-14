import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { assertStylesReady, gotoStyled } from "./lib/visual-smoke-gate.mjs";

const BASE = "http://127.0.0.1:3010";
const PASS = "Phase10-Auth-pass-32chars!!";
const ELECTION = "5610a13a-2325-4f9d-9860-349c1cc6ef27";
const OUT = path.resolve("docs/phase10/visual-evidence/after");
const WALK = path.resolve("docs/phase10/visual-evidence/walkthroughs");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(WALK, { recursive: true });

async function shot(page, dir, name) {
  const desktop = (page.viewportSize()?.width ?? 1440) >= 768;
  await assertStylesReady(page, { desktop });
  await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true });
  console.log("shot", name);
}

async function login(page, email) {
  await gotoStyled(page, `${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(400);
  await page.locator('input[type="email"]').first().fill(email);
  await page.locator('input[type="password"]').first().fill(PASS);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
}

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
await page.addInitScript(() => {
  localStorage.setItem("lorsain-theme", "light");
  document.documentElement.setAttribute("data-theme", "light");
});

// Directory national leadership (portraits)
await page.goto(`${BASE}/politicians?office=leadership`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(900);
const leadTab = page.getByRole("button", { name: /National leadership/i }).or(
  page.getByRole("link", { name: /National leadership/i }),
);
if (await leadTab.count()) {
  await leadTab.first().click();
  await page.waitForTimeout(1200);
}
await shot(page, OUT, "04c-directory-leadership-light");

// Campaign desk
await login(page, "p10-c-p10auth@example.local");
await page.goto(`${BASE}/campaign/${ELECTION}`, { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForTimeout(1500);
await shot(page, OUT, "12-campaign-auth-light");
await shot(page, WALK, "03-campaign-before");

const fundBtn = page.getByRole("button", { name: /Fundrais|Raise funds|Solicit/i });
const anyCamp = page.locator(".lo-campaign-desk button, .lo-campaign-actions button").first();
if (await fundBtn.count()) {
  await fundBtn.first().click();
  await page.waitForTimeout(2000);
  await shot(page, WALK, "04-campaign-fundraise-after");
} else if (await anyCamp.count()) {
  const label = await anyCamp.innerText().catch(() => "action");
  console.log("clicking campaign button", label.slice(0, 80));
  await anyCamp.click();
  await page.waitForTimeout(2000);
  await shot(page, WALK, "04-campaign-action-after");
} else {
  // dump buttons for debug
  const texts = await page.locator("button").allInnerTexts();
  console.log("buttons", texts.slice(0, 40));
  await shot(page, WALK, "04-campaign-no-action-button");
}

// Organize walkthrough on agenda
await login(page, "p10-a-p10auth@example.local");
await page.goto(`${BASE}/agenda`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1200);
await shot(page, WALK, "01-organize-before");
const outreach = page.getByRole("button", { name: /Constituency outreach/i });
if (await outreach.count()) {
  await outreach.first().click();
  await page.waitForTimeout(2200);
  await shot(page, WALK, "02-organize-after-feedback");
} else {
  const org = page.locator(".lo-organize button, [class*='Organizing'] button").first();
  if (await org.count()) {
    await org.click();
    await page.waitForTimeout(2200);
    await shot(page, WALK, "02-organize-after-feedback");
  } else {
    console.log("no organize button");
    await shot(page, WALK, "02-organize-no-button-found");
  }
}

// Mobile campaign
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
const m = await mobile.newPage();
await m.addInitScript(() => {
  localStorage.setItem("lorsain-theme", "light");
  document.documentElement.setAttribute("data-theme", "light");
});
await login(m, "p10-c-p10auth@example.local");
await m.goto(`${BASE}/campaign/${ELECTION}`, { waitUntil: "domcontentloaded" });
await m.waitForTimeout(1200);
await shot(m, OUT, "19-campaign-mobile-light");
await mobile.close();

await browser.close();
console.log("done");
