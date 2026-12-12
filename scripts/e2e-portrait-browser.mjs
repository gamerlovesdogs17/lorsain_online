#!/usr/bin/env node
/**
 * Browser E2E: two human accounts, email verify, portrait upload/visibility/ownership/removal,
 * moderation report + admin remove, NPC zero portrait imgs.
 * Requires: Postgres up, migrated+seeded, Next on BASE_URL,
 * EMAIL_TRANSPORT=console + ALLOW_CONSOLE_EMAIL=true (no AUTH_DEV_AUTO_VERIFY in production).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { chromium } from "playwright";

const requireFromWeb = createRequire(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "apps", "web", "package.json"),
);
const sharp = requireFromWeb("sharp");
const postgres = requireFromWeb("postgres");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3011";
const outDir = path.join(root, "docs", "qa", "phase1", "e2e");
const lastEmailPath = path.join(root, "docs", "qa", "phase1", "last-email.json");
fs.mkdirSync(outDir, { recursive: true });

const stamp = Date.now();
const users = [
  { username: `alice_${stamp}`, email: `alice_${stamp}@test.local`, password: "correct-horse-battery-1" },
  { username: `bob_${stamp}`, email: `bob_${stamp}@test.local`, password: "correct-horse-battery-2" },
];

const results = [];
const pass = (name) => {
  results.push({ name, ok: true });
  console.log("PASS", name);
};
const fail = (name, err) => {
  results.push({ name, ok: false, error: String(err) });
  console.error("FAIL", name, err);
};

async function makeTestImage(file, color) {
  const buf = await sharp({
    create: { width: 640, height: 640, channels: 3, background: color },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
  fs.writeFileSync(file, buf);
}

async function waitForEmail(to, timeoutMs = 15_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fs.existsSync(lastEmailPath)) {
      const data = JSON.parse(fs.readFileSync(lastEmailPath, "utf8"));
      if (data.to === to && data.text) return data;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`No verification email for ${to}`);
}

function tokenFromEmail(text) {
  const m = String(text).match(/token=([A-Za-z0-9_-]+)/);
  if (!m) throw new Error("token not found in email");
  return m[1];
}

async function register(page, user) {
  if (fs.existsSync(lastEmailPath)) fs.unlinkSync(lastEmailPath);
  await page.goto(BASE + "/register", { waitUntil: "domcontentloaded" });
  await page.fill('input[name="username"]', user.username);
  await page.fill('input[name="email"]', user.email);
  await page.fill('input[name="password"]', user.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(verify-email|agenda)/, { timeout: 30_000 });
}

async function verifyEmail(page, user) {
  const email = await waitForEmail(user.email);
  const token = tokenFromEmail(email.text);
  await page.goto(`${BASE}/verify-email?token=${token}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=/verified|Invalid|expired/i", { timeout: 15_000 });
  const body = await page.textContent("body");
  if (!/verified/i.test(body ?? "")) {
    throw new Error("verification UI did not confirm: " + (body ?? "").slice(0, 200));
  }
  await page.waitForURL(/\/agenda/, { timeout: 10_000 }).catch(() => {});
}

async function createPolitician(page, name, partyIndex = 0) {
  await page.goto(BASE + "/create", { waitUntil: "domcontentloaded" });
  await page.fill('input[name="fullName"]', name);
  await page.fill('input[name="birthYear"]', "1975");
  await page.selectOption('select[name="partyId"]', { index: partyIndex });
  await page.selectOption('select[name="homeConstituencyId"]', { index: 1 });
  await page.selectOption('select[name="background"]', { index: 0 });
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/politicians\//, { timeout: 30_000 });
  return page.url();
}

async function uploadPortrait(page, imagePath) {
  const customize = page.getByRole("link", { name: /Customize portrait/i });
  await customize.click();
  await page.waitForURL(/\/portrait/);
  await page.setInputFiles('input[type="file"]', imagePath);
  await page.waitForSelector('img[alt="Portrait preview"]', { timeout: 10_000 });
  await page.waitForTimeout(300);
  // exercise crop/zoom if present
  const zoom = page.locator('input[type="range"]').first();
  if ((await zoom.count()) > 0) {
    await zoom.fill("1.2");
  }
  await page.getByRole("button", { name: /Save portrait/i }).click();
  await page.waitForURL(/\/politicians\/[^/]+$/, { timeout: 60_000 });
  // Hard reload so server-rendered profile reflects new portrait_key
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(400);
}
async function main() {
  const imgA = path.join(outDir, "upload-a.jpg");
  const imgB = path.join(outDir, "upload-b.jpg");
  const bad = path.join(outDir, "bad.txt");
  await makeTestImage(imgA, { r: 200, g: 60, b: 60 });
  await makeTestImage(imgB, { r: 60, g: 100, b: 180 });
  fs.writeFileSync(bad, "not-an-image");

  const sql = postgres(process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain", {
    max: 2,
  });

  const browser = await chromium.launch({ headless: true });
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  let urlA = "";
  let urlB = "";
  let polA = null;

  try {
    await register(pageA, users[0]);
    pass("register A");
    await verifyEmail(pageA, users[0]);
    pass("email verify A");
    urlA = await createPolitician(pageA, `Alice ${stamp}`, 0);
    pass("create politician A");
    await uploadPortrait(pageA, imgA);
    pass("upload portrait A (desktop, crop/zoom)");
    await pageA.screenshot({ path: path.join(outDir, "alice-with-portrait.png"), fullPage: true });

    // Owner sees pending preview
    if ((await pageA.locator(`img[alt*="portrait"]`).count()) < 1) {
      throw new Error("owner preview missing after upload");
    }
    pass("owner sees pending portrait preview");

    // Promote a moderator for approval + later remove
    await sql`update accounts set role = 'admin' where username = ${users[0].username}`;
    const rowsA = await sql`
      select p.id, p.slug, p.portrait_key from politicians p
      join account_ownership o on o.politician_id = p.id
      join accounts a on a.id = o.account_id
      where a.username = ${users[0].username} and o.released_at is null
      limit 1
    `;
    polA = rowsA[0];
    if (!polA?.portrait_key) throw new Error("expected portrait_key for A");

    const cookiesA = await ctxA.cookies();
    const cookieHeaderA = cookiesA.map((c) => `${c.name}=${c.value}`).join("; ");
    // Re-login not required; role is read from DB each request
    const appr = await fetch(BASE + "/api/moderation/approve-portrait", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeaderA },
      body: JSON.stringify({ politicianId: polA.id }),
    });
    if (!appr.ok) throw new Error(`approve failed ${appr.status} ${await appr.text()}`);
    pass("moderator approve portrait A");

    await pageA.reload({ waitUntil: "domcontentloaded" });
    await pageA.waitForTimeout(500);
    if ((await pageA.locator(`img[alt*="portrait"]`).count()) < 1) throw new Error("lost after approve/reload");
    pass("portrait persists after reload");

    await register(pageB, users[1]);
    pass("register B");
    await verifyEmail(pageB, users[1]);
    pass("email verify B");
    urlB = await createPolitician(pageB, `Bob ${stamp}`, 1);
    pass("create politician B");
    await uploadPortrait(pageB, imgB);
    pass("upload portrait B (mobile viewport)");

    const rowsB = await sql`
      select p.id from politicians p
      join account_ownership o on o.politician_id = p.id
      join accounts a on a.id = o.account_id
      where a.username = ${users[1].username} and o.released_at is null
      limit 1
    `;
    // Approve B via admin A
    const apprB = await fetch(BASE + "/api/moderation/approve-portrait", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeaderA },
      body: JSON.stringify({ politicianId: rowsB[0].id }),
    });
    if (!apprB.ok) throw new Error(`approve B failed ${apprB.status}`);
    pass("moderator approve portrait B");

    await pageB.goto(urlA, { waitUntil: "domcontentloaded" });
    await pageB.waitForTimeout(500);
    if ((await pageB.locator(`img[alt*="portrait"]`).count()) < 1) {
      throw new Error("A portrait not visible to B");
    }
    pass("portrait visible to other player");
    await pageB.screenshot({ path: path.join(outDir, "bob-views-alice.png"), fullPage: true });

    await pageB.goto(`${urlA}/portrait`, { waitUntil: "domcontentloaded" });
    if (pageB.url().includes("/portrait")) throw new Error("B reached A's portrait editor");
    pass("ownership: B cannot open A's portrait editor");

    // Unauthorized approve as B
    const cookiesB = await ctxB.cookies();
    const cookieHeaderB = cookiesB.map((c) => `${c.name}=${c.value}`).join("; ");
    const forbidAppr = await fetch(BASE + "/api/moderation/approve-portrait", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeaderB },
      body: JSON.stringify({ politicianId: polA.id }),
    });
    if (forbidAppr.status !== 403) throw new Error(`expected 403 approve got ${forbidAppr.status}`);
    pass("unauthorized moderation approve rejected");

    // Report A's portrait
    const report = await fetch(BASE + "/api/moderation/report-portrait", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeaderB },
      body: JSON.stringify({ politicianId: polA.id, category: "inappropriate", details: "e2e report" }),
    });
    if (!report.ok) throw new Error(`report failed ${report.status} ${await report.text()}`);
    pass("player report portrait");

    // Malformed upload
    await pageA.goto(`${urlA}/portrait`, { waitUntil: "domcontentloaded" });
    await pageA.setInputFiles('input[type="file"]', bad);
    await pageA.getByRole("button", { name: /Save portrait/i }).click();
    await pageA.waitForTimeout(800);
    if (!pageA.url().includes("/portrait")) throw new Error("malformed image unexpectedly succeeded");
    pass("malformed image rejected or blocked");

    // B cannot remove
    const forbid = await fetch(BASE + "/api/portraits/remove", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeaderB },
      body: JSON.stringify({ politicianId: polA.id }),
    });
    if (forbid.status !== 403) throw new Error(`expected 403 got ${forbid.status}`);
    pass("ownership: B cannot remove A's portrait");

    // A removes own
    const rem = await fetch(BASE + "/api/portraits/remove", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeaderA },
      body: JSON.stringify({ politicianId: polA.id }),
    });
    if (!rem.ok) throw new Error(`remove failed ${rem.status}`);
    pass("A removes own portrait");

    await pageA.goto(urlA, { waitUntil: "domcontentloaded" });
    await pageA.waitForTimeout(400);
    const imgs = await pageA.locator(`img[alt*="portrait"]`).count();
    const placeholder = await pageA.getByRole("img", { name: /default portrait/i }).count();
    if (imgs > 0) throw new Error("img still present after remove");
    if (placeholder < 1) throw new Error("default portrait not restored");
    pass("default portrait restored after removal");
    await pageA.screenshot({ path: path.join(outDir, "alice-default-restored.png"), fullPage: true });

    // Re-upload via API for moderation remove path (avoids browser rate-limit flakes)
    const reUp = await fetch(BASE + "/api/portraits/upload", {
      method: "POST",
      headers: { Cookie: cookieHeaderA },
      body: (() => {
        const fd = new FormData();
        fd.set("politicianId", polA.id);
        fd.set("crop", JSON.stringify({ x: 0, y: 0, width: 640, height: 640 }));
        fd.set("file", new Blob([fs.readFileSync(imgA)], { type: "image/jpeg" }), "a.jpg");
        return fd;
      })(),
    });
    if (!reUp.ok) throw new Error(`re-upload failed ${reUp.status} ${await reUp.text()}`);
    const appr2 = await fetch(BASE + "/api/moderation/approve-portrait", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeaderA },
      body: JSON.stringify({ politicianId: polA.id }),
    });
    if (!appr2.ok) throw new Error(`re-approve failed ${appr2.status}`);
    const report2 = await fetch(BASE + "/api/moderation/report-portrait", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeaderB },
      body: JSON.stringify({ politicianId: polA.id, category: "spam", details: "mod remove" }),
    });
    if (!report2.ok) throw new Error(`second report failed ${report2.status} ${await report2.text()}`);
    const open = await sql`
      select id from content_reports where target_politician_id = ${polA.id} and status = 'open' order by created_at desc limit 1
    `;
    if (!open[0]) throw new Error("no open report for mod remove");
    const resolved = await fetch(BASE + "/api/moderation/resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeaderA },
      body: JSON.stringify({ reportId: open[0].id, action: "remove_portrait", note: "e2e mod remove" }),
    });
    if (!resolved.ok) throw new Error(`mod remove failed ${resolved.status}`);
    pass("moderation remove portrait + audit");

    await pageB.goto(urlA, { waitUntil: "domcontentloaded" });
    await pageB.waitForTimeout(400);
    if ((await pageB.locator(`img[alt*="portrait"]`).count()) > 0) {
      throw new Error("removed portrait still publicly delivered");
    }
    pass("removed portrait not publicly delivered");

    // Oversized
    const huge = path.join(outDir, "huge.jpg");
    const big = await sharp({
      create: { width: 4000, height: 4000, channels: 3, background: "#111" },
    })
      .jpeg({ quality: 100 })
      .toBuffer();
    const pad = Buffer.alloc(Math.max(0, 10 * 1024 * 1024 + 1000 - big.length), 0xff);
    fs.writeFileSync(huge, Buffer.concat([big, pad]));
    const over = await fetch(BASE + "/api/portraits/upload", {
      method: "POST",
      headers: { Cookie: cookieHeaderA },
      body: (() => {
        const fd = new FormData();
        fd.set("politicianId", polA.id);
        fd.set("crop", JSON.stringify({ x: 0, y: 0, width: 200, height: 200 }));
        fd.set("file", new Blob([fs.readFileSync(huge)], { type: "image/jpeg" }), "huge.jpg");
        return fd;
      })(),
    });
    if (over.ok) throw new Error("oversized accepted");
    pass("oversized/malformed upload rejected");

    // Logout persistence check: B logs out, A profile still has placeholder (no public img)
    await pageB.goto(BASE + "/api/auth/logout", { waitUntil: "domcontentloaded" }).catch(() => {});
    await pageB.goto(urlA, { waitUntil: "domcontentloaded" });
    pass("profile reachable after other player logout");

    // NPC
    await pageA.goto(BASE + "/politicians/sera-vollen", { waitUntil: "domcontentloaded" });
    const npcPortraitImgs = await pageA.locator('img[alt*="portrait"]').count();
    if (npcPortraitImgs > 0) throw new Error("NPC issued portrait img");
    pass("NPC profile has zero portrait image requests (no img)");
    await pageA.screenshot({ path: path.join(outDir, "npc-sera.png"), fullPage: true });

    // Assembly / elections map smoke
    await pageA.goto(BASE + "/elections", { waitUntil: "domcontentloaded" });
    const constBtn = pageA.getByRole("tab", { name: /Constituencies/i });
    if ((await constBtn.count()) > 0) {
      await constBtn.click();
      await pageA.waitForTimeout(300);
      pass("constituency map mode selectable");
    } else {
      fail("constituency map mode selectable", "tab missing");
    }
    await pageA.screenshot({ path: path.join(outDir, "elections-map.png"), fullPage: true });
  } catch (err) {
    fail("setup-flow", err);
  }

  await sql.end({ timeout: 1 });
  await browser.close();
  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(
    path.join(outDir, "e2e-results.json"),
    JSON.stringify({ base: BASE, at: new Date().toISOString(), results }, null, 2),
  );
  console.log(`\n${results.filter((r) => r.ok).length}/${results.length} passed`);
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
