/**
 * Capture Phase 10 after-screenshots from local isolated world (port 3010).
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { assertStylesReady, gotoStyled } from "./lib/visual-smoke-gate.mjs";

const BASE = process.env.LORSAIN_EVIDENCE_BASE || "http://127.0.0.1:3010";
const OUT = path.resolve("docs/phase10/visual-evidence/after");
const RETURN_OUT = path.resolve("docs/phase10/visual-evidence/returning-player");
const WALK_OUT = path.resolve("docs/phase10/visual-evidence/walkthroughs");
const PASS = process.env.QA_PASSWORD || "Phase10-Auth-pass-32chars!!";
for (const d of [OUT, RETURN_OUT, WALK_OUT]) fs.mkdirSync(d, { recursive: true });

async function shot(page, dir, name, full = true) {
  await assertStylesReady(page, { desktop: (page.viewportSize()?.width ?? 1440) >= 768 });
  const fp = path.join(dir, `${name}.png`);
  await page.screenshot({ path: fp, fullPage: full, type: "png" });
  console.log("shot", path.relative(process.cwd(), fp));
}

async function login(page, email) {
  await gotoStyled(page, `${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(400);
  await page.locator('input[type="email"], input[name="email"]').first().fill(email);
  await page.locator('input[type="password"], input[name="password"]').first().fill(PASS);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForTimeout(1600);
}

const sql = postgres(process.env.DATABASE_URL || "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase10", {
  max: 1,
});
const campRows = await sql`
  select e.id as election_id
  from candidacies c
  join elections e on e.id = c.election_id
  join politicians p on p.id = c.politician_id
  where p.slug = 'p10-cora-p10auth'
  limit 1
`;
const electionId = campRows[0]?.election_id ?? null;
await sql.end();
console.log("campaign election", electionId);

const browser = await chromium.launch({ headless: true });

async function withTheme(page, theme) {
  await page.addInitScript((t) => {
    localStorage.setItem("lorsain-theme", t);
    document.documentElement.setAttribute("data-theme", t);
  }, theme);
}

const desk = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await desk.newPage();
await withTheme(page, "light");

const publicPages = [
  ["01-homepage-light", "/"],
  ["02-news-light", "/news"],
  ["03-assembly-light", "/assembly"],
  ["04-directory-light", "/politicians"],
  ["05-president-dossier-light", "/politicians/mara-velic-npc001"],
  ["05b-leader-dossier-light", "/politicians"],
  ["06-party-lab-light", "/parties/PARTY_LAB"],
  ["07-cabinet-light", "/executive/cabinet"],
  ["08-ministry-finance-light", "/executive/ministry/finance"],
  ["09-ministry-labour-light", "/executive/ministry/labour"],
  ["09b-ministry-economy-light", "/executive/ministry/economy"],
];

for (const [name, route] of publicPages) {
  if (name === "05b-leader-dossier-light") {
    await page.goto(`${BASE}/politicians`, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForTimeout(700);
    // Prefer a party leader link if present; else first politician card
    const leader = page.locator('a[href*="/politicians/"]').filter({ hasText: /Kalen|Soren|Orsen|Talin/i }).first();
    if (await leader.count()) {
      await leader.click();
      await page.waitForTimeout(1000);
    } else {
      const first = page.locator('a[href^="/politicians/"]').first();
      if (await first.count()) {
        await first.click();
        await page.waitForTimeout(1000);
      }
    }
    await shot(page, OUT, name);
    continue;
  }
  await gotoStyled(page, `${BASE}${route}`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  await shot(page, OUT, name);
}

await page.evaluate(() => {
  localStorage.setItem("lorsain-theme", "dark");
  document.documentElement.setAttribute("data-theme", "dark");
});
for (const [name, route] of [
  ["03b-assembly-dark", "/assembly"],
  ["02b-news-dark", "/news"],
  ["04b-directory-dark", "/politicians"],
  ["08b-ministry-finance-dark", "/executive/ministry/finance"],
]) {
  await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await shot(page, OUT, name);
}

await page.evaluate(() => {
  localStorage.setItem("lorsain-theme", "light");
  document.documentElement.setAttribute("data-theme", "light");
});

const authAgendas = [
  ["10-agenda-unelected-light", "p10-a-p10auth@example.local"],
  ["10b-agenda-member-light", "p10-b-p10auth@example.local"],
  ["11-agenda-candidate-light", "p10-c-p10auth@example.local"],
  ["11b-agenda-assembly-light", "p10-d-p10auth@example.local"],
  ["11c-agenda-leader-light", "p10-e-p10auth@example.local"],
  ["11d-agenda-minister-light", "p10-f-p10auth@example.local"],
];

for (const [name, email] of authAgendas) {
  await login(page, email);
  await page.goto(`${BASE}/agenda`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(1100);
  await shot(page, OUT, name);
  // Returning-player capture (post 1-month sim advance already applied)
  await shot(page, RETURN_OUT, name.replace("agenda-", "return-"));
}

await login(page, "p10-c-p10auth@example.local");
if (electionId) {
  await page.goto(`${BASE}/campaign/${electionId}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(1200);
  await shot(page, OUT, "12-campaign-auth-light");
} else {
  await page.goto(`${BASE}/elections`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await shot(page, OUT, "12-campaign-fallback-elections-light");
}

await login(page, "p10-f-p10auth@example.local");
await page.goto(`${BASE}/executive/ministry/finance`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1000);
await shot(page, OUT, "13-ministry-finance-auth-light");

// Organizing walkthrough (Account A)
await login(page, "p10-a-p10auth@example.local");
await page.goto(`${BASE}/agenda`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(900);
await shot(page, WALK_OUT, "01-organize-before");
const organizeBtn = page
  .locator("button")
  .filter({ hasText: /organize|canvass|town hall|constituent|rally/i })
  .first();
if (await organizeBtn.count()) {
  await organizeBtn.click();
  await page.waitForTimeout(1800);
  await shot(page, WALK_OUT, "02-organize-after-feedback");
} else {
  const anyAction = page.locator("[data-testid='organize-action'], .lo-organize button, form button[type='submit']").first();
  if (await anyAction.count()) {
    await anyAction.click();
    await page.waitForTimeout(1800);
    await shot(page, WALK_OUT, "02-organize-after-feedback");
  } else {
    await shot(page, WALK_OUT, "02-organize-no-button-found");
  }
}

// Campaign fundraise walkthrough
await login(page, "p10-c-p10auth@example.local");
if (electionId) {
  await page.goto(`${BASE}/campaign/${electionId}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1000);
  await shot(page, WALK_OUT, "03-campaign-before");
  const fundBtn = page.locator("button").filter({ hasText: /fundrais|solicit|raise/i }).first();
  if (await fundBtn.count()) {
    await fundBtn.click();
    await page.waitForTimeout(1800);
    await shot(page, WALK_OUT, "04-campaign-fundraise-after");
  } else {
    const spend = page.locator("button").filter({ hasText: /advertis|canvass|rally|spend|mobilize/i }).first();
    if (await spend.count()) {
      await spend.click();
      await page.waitForTimeout(1800);
      await shot(page, WALK_OUT, "04-campaign-action-after");
    } else {
      await shot(page, WALK_OUT, "04-campaign-no-action-button");
    }
  }
}

await desk.close();

// Mobile light + dark
for (const theme of ["light", "dark"]) {
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mpage = await mobile.newPage();
  await withTheme(mpage, theme);
  for (const [name, route] of [
    [`14-assembly-mobile-${theme}`, "/assembly"],
    [`15-news-mobile-${theme}`, "/news"],
    [`16-directory-mobile-${theme}`, "/politicians"],
    [`17-cabinet-mobile-${theme}`, "/executive/cabinet"],
  ]) {
    await mpage.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
    await mpage.waitForTimeout(700);
    await shot(mpage, OUT, name);
  }
  await login(mpage, "p10-a-p10auth@example.local");
  await mpage.goto(`${BASE}/agenda`, { waitUntil: "domcontentloaded" });
  await mpage.waitForTimeout(1000);
  await shot(mpage, OUT, `18-agenda-mobile-${theme}`);
  if (electionId) {
    await login(mpage, "p10-c-p10auth@example.local");
    await mpage.goto(`${BASE}/campaign/${electionId}`, { waitUntil: "domcontentloaded" });
    await mpage.waitForTimeout(1000);
    await shot(mpage, OUT, `19-campaign-mobile-${theme}`);
  }
  await mobile.close();
}

await browser.close();
console.log("done", OUT);
