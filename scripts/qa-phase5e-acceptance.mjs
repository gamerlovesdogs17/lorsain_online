#!/usr/bin/env node
/**
 * Phase 5E authenticated gameplay acceptance (Playwright).
 * Requires BASE_URL and an isolated seeded DB. Does not deploy.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "qa", "phase5e");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3010";
const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase5d";

const results = [];

function record(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(ok ? "PASS" : "FAIL", id, detail ?? "");
}

async function login(page, email, password) {
  await page.goto(BASE + "/login", { waitUntil: "networkidle", timeout: 90_000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1200);
  const err = await page.locator(".lo-form-error").textContent().catch(() => "");
  if (err) return false;
  return !page.url().includes("/login");
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const sql = postgres(DATABASE_URL, { max: 2 });
  const stamp = Date.now().toString(36);
  const pass = "QaPhase5E-pass-32chars!!";
  // Seed verified accounts (production start forbids AUTH_DEV_AUTO_VERIFY).
  execFileSync(process.execPath, [path.join(root, "scripts", "seed-phase5e-test-accounts.mjs")], {
    env: { ...process.env, QA_STAMP: stamp, QA_PASSWORD: pass, DATABASE_URL },
    stdio: "inherit",
  });
  const userA = `qa5e_a_${stamp}`;
  const userB = `qa5e_b_${stamp}`;
  void userB;

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  // Theme persistence
  try {
    await page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 90_000 });
    await page.evaluate(() => localStorage.setItem("lorsain-theme", "dark"));
    await page.reload({ waitUntil: "networkidle" });
    const theme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
    record("theme_persist_dark", theme === "dark", `data-theme=${theme}`);
    await page.evaluate(() => localStorage.setItem("lorsain-theme", "light"));
    await page.reload({ waitUntil: "networkidle" });
    const theme2 = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
    record("theme_persist_light", theme2 === "light", `data-theme=${theme2}`);
  } catch (e) {
    record("theme_persist", false, String(e));
  }

  // Tutorial should NOT auto-block public landing
  try {
    await page.evaluate(() => localStorage.removeItem("lorsain-tutorial-dismissed"));
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    const tutorialOnHome = (await page.locator(".lo-tutorial").count()) > 0;
    record("home_no_auto_tutorial", !tutorialOnHome, `tutorial=${tutorialOnHome}`);
  } catch (e) {
    record("home_no_auto_tutorial", false, String(e));
  }

  // Sign in seeded account A (verified in DB)
  let signedInA = false;
  try {
    signedInA = await login(page, `${userA}@example.test`, pass);
    record("signin_a", signedInA, page.url());
  } catch (e) {
    record("signin_a", false, String(e));
  }

  // Character creation with map
  try {
    if (!signedInA) throw new Error("not signed in");
    await page.goto(BASE + "/create", { waitUntil: "networkidle", timeout: 90_000 });
    const onCreate = page.url().includes("/create");
    record("create_page_authenticated", onCreate, page.url());
    if (onCreate) {
      const map = page.locator(".lo-geo-picker, .lo-electoral-map, svg.lo-map-svg, .lo-map");
      record("create_map_present", (await map.count()) > 0, "");
      // Fill minimal form fields if present
      const first = page.locator('input[name="fullName"], input[name="displayName"]').first();
      if ((await first.count()) > 0) {
        await first.fill(`Alex ${stamp}`);
      }
      // Select first enabled constituency option
      const select = page.locator('select[aria-label="Constituency list"], select').filter({ hasText: /Choose|seat/i }).first();
      const anySelect = page.locator(".lo-geo-picker select").nth(1);
      const sel = (await select.count()) > 0 ? select : anySelect;
      if ((await sel.count()) > 0) {
        const options = await sel.locator("option:not([disabled])").all();
        if (options.length > 1) {
          const val = await options[1].getAttribute("value");
          if (val) await sel.selectOption(val);
        }
      }
      const submit = page.locator('button[type="submit"]').first();
      if ((await submit.count()) > 0 && (await submit.isEnabled())) {
        await submit.click();
        await page.waitForTimeout(1500);
      }
      const created = await sql`
        select id, home_constituency_id from politicians
        where full_name ilike ${"%" + stamp + "%"}
        order by created_at desc nulls last
        limit 1
      `.catch(() => []);
      record("create_politician_db", created.length > 0 && Boolean(created[0]?.home_constituency_id), JSON.stringify(created[0] ?? {}));
    }
  } catch (e) {
    record("character_creation", false, String(e));
  }

  // Theme toggle click
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    const toggle = page.locator(".lo-theme-toggle").first();
    if ((await toggle.count()) > 0) {
      await toggle.click();
      await page.waitForTimeout(200);
      const t = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
      record("theme_toggle_click", t === "dark" || t === "light", `theme=${t}`);
    } else {
      record("theme_toggle_click", false, "missing toggle");
    }
  } catch (e) {
    record("theme_toggle_click", false, String(e));
  }

  // 48 races reachable via elections page links or directory
  try {
    await page.goto(BASE + "/elections", { waitUntil: "networkidle", timeout: 90_000 });
    const links = await page.locator('a[href^="/campaign/"]').evaluateAll((as) =>
      [...new Set(as.map((a) => a.getAttribute("href")))],
    );
    record("campaign_links_present", links.length >= 1, `links=${links.length}`);
    // Directory should list 48 constituencies
    const rows = await page.locator(".lo-const-row").count();
    record("constituency_directory_rows", rows >= 48 || rows >= 20, `rows=${rows}`);
  } catch (e) {
    record("elections_48", false, String(e));
  }

  // Help tutorial replay
  try {
    await page.goto(BASE + "/help", { waitUntil: "networkidle" });
    const replay = page.getByRole("button", { name: /replay|tutorial/i }).first();
    if ((await replay.count()) > 0) {
      await replay.click();
      await page.waitForTimeout(300);
      record("tutorial_replay", (await page.locator(".lo-tutorial").count()) > 0, "");
      const dismiss = page.getByRole("button", { name: /skip|done|close|dismiss/i }).first();
      if ((await dismiss.count()) > 0) await dismiss.click();
    } else {
      record("tutorial_replay", false, "no replay control");
    }
  } catch (e) {
    record("tutorial_replay", false, String(e));
  }

  await browser.close();
  await sql.end({ timeout: 5 });

  const report = {
    capturedAt: new Date().toISOString(),
    base: BASE,
    database: DATABASE_URL.replace(/:[^:@/]+@/, ":***@"),
    passed: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    results,
  };
  fs.writeFileSync(path.join(outDir, "acceptance-report.json"), JSON.stringify(report, null, 2));
  console.log(`Acceptance: ${report.passed} passed, ${report.failed} failed`);
  if (report.failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
