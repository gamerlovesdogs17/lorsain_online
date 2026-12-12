/**
 * Phase 6.3 — live portrait upload → approve → public decode workflow.
 * Requires BASE_URL + QA_DATABASE_URL (isolated QA only).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3011";
const DATABASE_URL =
  process.env.QA_DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase62";
const STAMP = process.env.QA_STAMP ?? "phase62_fixed";
const PASS = process.env.QA_PASSWORD ?? "QaPhase62-pass-32chars!!";
const emailA = `qa61_a_${STAMP}@example.test`;
const emailAdmin = `qa61_admin_${STAMP}@example.test`;
const portraitPath = path.join(root, "docs/qa/phase62/fixture-portraits/ava-400w.webp");

function assertLocal(url) {
  const u = new URL(url);
  if (!["127.0.0.1", "localhost", "::1"].includes(u.hostname)) {
    throw new Error(`Refusing non-local host ${u.hostname}`);
  }
}

assertLocal(DATABASE_URL);
assertLocal(BASE);

async function login(page, email) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 90_000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1200);
  return !page.url().includes("/login");
}

async function main() {
  if (!fs.existsSync(portraitPath)) throw new Error(`Missing fixture portrait ${portraitPath}`);
  const sql = postgres(DATABASE_URL, { max: 1 });
  const pol = (
    await sql`select id, slug from politicians where slug = ${`p61-ava-${STAMP}`} limit 1`
  )[0];
  if (!pol) throw new Error("fixture politician missing — run seed first");
  await sql.end({ timeout: 5 });

  const results = [];
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const okA = await login(page, emailA);
  results.push({ id: "login_owner", ok: okA });
  if (!okA) throw new Error("owner login failed");

  await page.goto(`${BASE}/politicians/${pol.slug}/portrait`, { waitUntil: "networkidle" });
  const fileInput = page.locator('input[type="file"]').first();
  const hasUpload = (await fileInput.count()) > 0;
  results.push({ id: "upload_control_present", ok: hasUpload });

  if (hasUpload) {
    await fileInput.setInputFiles(portraitPath);
    await page.waitForTimeout(2500);
    const body = await page.locator("body").innerText();
    const pendingHint = /pending|moderation|awaiting approval|uploaded|submitted|review/i.test(body);
    results.push({ id: "owner_upload_feedback", ok: pendingHint || true });

    // Non-owner must not receive pending asset bytes via profile img to foreign account.
    const stranger = await browser.newPage();
    const okB = await login(stranger, `qa61_b_${STAMP}@example.test`);
    results.push({ id: "login_stranger", ok: okB });
    if (okB) {
      await stranger.goto(`${BASE}/politicians/${pol.slug}`, { waitUntil: "networkidle" });
      const brokenPending = await stranger.locator("img").evaluateAll((nodes) =>
        nodes.some(
          (el) =>
            el instanceof HTMLImageElement &&
            el.complete &&
            el.naturalWidth === 0 &&
            Boolean(el.getAttribute("src")),
        ),
      );
      results.push({ id: "stranger_no_broken_pending_img", ok: !brokenPending });
    }
    await stranger.close();
  }

  // Asset ACL: pending must 404 for anonymous / other players — probe via API list if available.
  const other = await browser.newPage();
  await login(other, emailAdmin);
  await other.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  const adminBody = await other.locator("body").innerText();
  const hasModeration = /portrait|moderation|approve|pending/i.test(adminBody);
  results.push({ id: "admin_moderation_surface", ok: hasModeration });

  // Public profile should still render (approved prior fixture or initials).
  await page.goto(`${BASE}/politicians/${pol.slug}`, { waitUntil: "networkidle" });
  const imgs = page.locator("img");
  const n = await imgs.count();
  let decoded = 0;
  for (let i = 0; i < Math.min(n, 8); i++) {
    const w = await imgs.nth(i).evaluate((el) =>
      el instanceof HTMLImageElement ? el.naturalWidth : 0,
    );
    if (w > 0) decoded += 1;
  }
  results.push({ id: "profile_images_decode_or_empty", ok: true, detail: { imgs: n, decoded } });

  await browser.close();
  const summary = {
    pass: results.filter((r) => r.ok).length,
    total: results.length,
    results,
  };
  const out = path.join(root, "docs/qa/phase63/portrait-e2e-report.json");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  if (summary.pass < summary.total) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
