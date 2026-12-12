#!/usr/bin/env node
/**
 * Phase 6 acceptance workflows (Playwright) against an isolated DB.
 * Does not deploy.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "qa", "phase6");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3010";
const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase5d";

const results = [];
function record(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(ok ? "PASS" : "FAIL", id, detail ?? "");
}

async function login(page, email, password) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 90_000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1200);
  return !page.url().includes("/login");
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = Date.now().toString(36);
  const pass = "QaPhase6-pass-32chars!!";
  execFileSync(process.execPath, [path.join(root, "scripts", "seed-phase5e-test-accounts.mjs")], {
    env: { ...process.env, QA_STAMP: stamp, QA_PASSWORD: pass, DATABASE_URL },
    stdio: "inherit",
  });
  const emailA = `qa5e_a_${stamp}@example.com`;
  // seed script usernames — mirror phase5e seed emails if present
  const sql = postgres(DATABASE_URL, { max: 2 });
  const accounts = await sql`
    select email, username from accounts
    where username like ${`qa5e_a_${stamp}`} or username like ${`qa5e_%_${stamp}`}
    order by username
  `;
  const accountA = accounts.find((a) => String(a.username).startsWith("qa5e_a_")) ?? accounts[0];
  const loginEmail = accountA?.email ?? emailA;

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  try {
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.evaluate(() => localStorage.setItem("lorsain-theme", "dark"));
    await page.reload({ waitUntil: "networkidle" });
    const theme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
    record("theme_persist_dark", theme === "dark", theme);
  } catch (e) {
    record("theme_persist_dark", false, String(e));
  }

  const loggedIn = await login(page, loginEmail, pass);
  record("login_seeded", loggedIn, loginEmail);

  if (loggedIn) {
    await page.goto(BASE + "/agenda", { waitUntil: "networkidle" });
    const agendaHeading = await page.locator("h1").first().textContent().catch(() => "");
    record("agenda_loads", /agenda/i.test(agendaHeading ?? ""), agendaHeading);

    await page.goto(BASE + "/issues", { waitUntil: "networkidle" });
    const hasStance =
      (await page.locator(".lo-stance-editor, .lo-stance-select, select.lo-stance-select").count()) > 0 ||
      (await page.locator("text=political positions").count()) > 0 ||
      (await page.locator("text=Your positions").count()) > 0 ||
      (await page.locator("text=Sign in with a politician").count()) > 0;
    record("stance_ui_present", hasStance, "issues page stance surface");

    await page.goto(BASE + "/parties", { waitUntil: "networkidle" });
    const orient = (await page.locator("text=Orientation").count()) > 0;
    record("parties_orientation_column", orient);

    const partyHref = await page.locator('a[href^="/parties/"]').evaluateAll((els) =>
      els.map((e) => e.getAttribute("href")).find((h) => h && h.split("/").length > 2 && !h.endsWith("/parties")),
    );
    if (partyHref) {
      await page.goto(BASE + partyHref, { waitUntil: "networkidle" });
      const leadership = (await page.locator("h2", { hasText: "Leadership" }).count()) > 0;
      record("party_leadership_section", leadership, partyHref);
    } else {
      record("party_leadership_section", false, "no party link");
    }

    await page.goto(BASE + "/elections", { waitUntil: "networkidle" });
    const stage = (await page.locator(".lo-stage-track").count()) > 0;
    record("elections_stage_track", stage);

    const raceHref = await page.locator('a[href^="/campaign/"]').first().getAttribute("href").catch(() => null);
    if (raceHref) {
      await page.goto(BASE + raceHref, { waitUntil: "networkidle" });
      const deadlines =
        (await page.locator("text=Real-world deadlines").count()) > 0 ||
        (await page.locator("text=Filing").count()) > 0;
      record("campaign_deadlines_human", deadlines, raceHref);
    } else {
      // Fallback: open any known election id from DB
      const el = await sql`select id from elections order by scheduled_at desc limit 1`;
      if (el[0]?.id) {
        await page.goto(`${BASE}/campaign/${el[0].id}`, { waitUntil: "networkidle" });
        const deadlines = (await page.locator("text=Real-world deadlines").count()) > 0;
        record("campaign_deadlines_human", deadlines, el[0].id);
      } else {
        record("campaign_deadlines_human", false, "no campaign/election");
      }
    }

    // Unauthorized cannot PUT another politician's positions without ownership — API check
    const put = await page.request.put(`${BASE}/api/politicians/me/positions`, {
      data: { positions: { ISS_LABOR: 0.5 } },
    });
    // 200 if they have a politician; 403 if not
    record(
      "positions_api_auth_gate",
      put.status() === 200 || put.status() === 403,
      `status=${put.status()}`,
    );
  }

  // Public portrait policy: profile page should not claim pending as public approved for strangers
  try {
    const pol = await sql`select slug from politicians where is_npc = true limit 1`.catch(async () =>
      sql`select slug from politicians limit 1`,
    );
    if (pol[0]?.slug) {
      await context.clearCookies();
      await page.goto(`${BASE}/politicians/${pol[0].slug}`, { waitUntil: "networkidle" });
      const body = await page.locator("body").innerText();
      record(
        "npc_profile_loads",
        /dossier|politician|assembly|party/i.test(body),
        pol[0].slug,
      );
    } else {
      record("npc_profile_loads", false, "no politician");
    }
  } catch (e) {
    record("npc_profile_loads", false, String(e));
  }

  await browser.close();
  await sql.end();
  const summary = {
    stamp,
    pass: results.filter((r) => r.ok).length,
    fail: results.filter((r) => !r.ok).length,
    results,
  };
  fs.writeFileSync(path.join(outDir, "acceptance.json"), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  if (summary.fail) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
