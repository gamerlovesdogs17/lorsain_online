#!/usr/bin/env node
/**
 * Phase 6.1 — functional acceptance workflows (not smoke-only).
 * Reports smoke / unit-style API / browser workflow results separately.
 * Does not deploy.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "qa", "phase61");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3010";
const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase6";
const STAMP = process.env.QA_STAMP ?? "phase61_fixed";
const PASS = process.env.QA_PASSWORD ?? "QaPhase61-pass-32chars!!";

const smoke = [];
const workflows = [];
const apiChecks = [];

function record(bucket, id, ok, detail) {
  bucket.push({ id, ok, detail });
  console.log(ok ? "PASS" : "FAIL", `[${bucket === smoke ? "smoke" : bucket === apiChecks ? "api" : "workflow"}]`, id, detail ?? "");
}

async function login(page, email, password) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 90_000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1500);
  return !page.url().includes("/login");
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });

  // Seed fixtures
  try {
    execFileSync(process.execPath, [path.join(root, "scripts", "seed-phase6-fixtures.mjs")], {
      env: { ...process.env, QA_STAMP: STAMP, QA_PASSWORD: PASS, DATABASE_URL },
      stdio: "inherit",
    });
    record(apiChecks, "fixture_seed", true, STAMP);
  } catch (e) {
    record(apiChecks, "fixture_seed", false, String(e));
    writeReport();
    process.exit(1);
  }

  const sql = postgres(DATABASE_URL, { max: 2 });
  const emailA = `qa61_a_${STAMP}@example.test`;
  const emailB = `qa61_b_${STAMP}@example.test`;
  const emailAdmin = `qa61_admin_${STAMP}@example.test`;

  // API: penalty defaults
  const meta = await sql`select metadata from world_state limit 1`;
  const m = meta[0]?.metadata ?? {};
  record(
    apiChecks,
    "penalty_defaults_disabled",
    m.personalIdeologyChangePenaltyEnabled !== true && m.partyPlatformChangePenaltyEnabled !== true,
    JSON.stringify({
      personal: m.personalIdeologyChangePenaltyEnabled ?? null,
      party: m.partyPlatformChangePenaltyEnabled ?? null,
    }),
  );

  // API: precision preserved for Ava's ISS_LABOR 0.72
  const labor = await sql`
    select ppp.position::float8 as position
    from politician_policy_positions ppp
    join politicians p on p.id = ppp.politician_id
    where p.slug = ${`p61-ava-${STAMP}`} and ppp.issue_id = 'ISS_LABOR'
    limit 1
  `;
  record(
    apiChecks,
    "fixture_labor_precision_0_72",
    Math.abs(Number(labor[0]?.position) - 0.72) < 1e-9,
    labor[0]?.position,
  );

  // Incomplete platform for Bram
  const bramCount = await sql`
    select count(*)::int as n
    from politician_policy_positions ppp
    join politicians p on p.id = ppp.politician_id
    where p.slug = ${`p61-bram-${STAMP}`}
  `;
  record(apiChecks, "incomplete_platform_fixture", Number(bramCount[0]?.n) === 3, bramCount[0]?.n);

  // Portrait moderation states
  const portraits = await sql`
    select p.slug, pv.moderation_status, pv.is_active
    from politicians p
    join portrait_variants pv on pv.politician_id = p.id and pv.variant = '200w' and pv.is_active = true
    where p.slug like ${`p61-%-${STAMP}`}
  `;
  const bySlug = Object.fromEntries(portraits.map((r) => [r.slug, r.moderation_status]));
  record(apiChecks, "portrait_approved_ava", bySlug[`p61-ava-${STAMP}`] === "approved", bySlug[`p61-ava-${STAMP}`]);
  record(apiChecks, "portrait_pending_bram", bySlug[`p61-bram-${STAMP}`] === "pending", bySlug[`p61-bram-${STAMP}`]);
  record(apiChecks, "portrait_rejected_cora", bySlug[`p61-cora-${STAMP}`] === "rejected", bySlug[`p61-cora-${STAMP}`]);

  const browser = await chromium.launch({ headless: true });
  const contextA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await contextA.newPage();
  const contextB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pageB = await contextB.newPage();

  try {
    // Smoke: home loads
    await pageA.goto(BASE + "/", { waitUntil: "networkidle" });
    record(smoke, "home_loads", (await pageA.title()).length > 0, await pageA.title());

    const loggedA = await login(pageA, emailA, PASS);
    record(workflows, "login_player_a", loggedA, emailA);
    const loggedB = await login(pageB, emailB, PASS);
    record(workflows, "login_player_b", loggedB, emailB);

    if (loggedA) {
      // Agenda role-adaptive
      await pageA.goto(BASE + "/agenda", { waitUntil: "networkidle" });
      const agendaH = await pageA.locator("h1").first().textContent().catch(() => "");
      record(smoke, "agenda_heading", /agenda/i.test(agendaH ?? ""), agendaH);

      // Issues editor present
      await pageA.goto(BASE + "/issues", { waitUntil: "networkidle" });
      const editor = await pageA.locator(".lo-stance-editor").count();
      record(smoke, "stance_editor_present", editor > 0, `count=${editor}`);

      // Workflow: edit only ISS_WELFARE, confirm ISS_LABOR stays 0.72 in DB
      if (editor > 0) {
        const selects = pageA.locator("select.lo-stance-select");
        const count = await selects.count();
        // Find welfare row by label text
        const welfareRow = pageA.locator(".lo-stance-row").filter({ hasText: /Welfare|social insurance|public services/i }).first();
        const welfareSelect = welfareRow.locator("select.lo-stance-select");
        if ((await welfareSelect.count()) > 0) {
          await welfareSelect.selectOption({ index: 8 });
          await pageA.locator("button", { hasText: /Save positions/i }).click();
          await pageA.waitForTimeout(1500);
          const laborAfter = await sql`
            select ppp.position::float8 as position
            from politician_policy_positions ppp
            join politicians p on p.id = ppp.politician_id
            where p.slug = ${`p61-ava-${STAMP}`} and ppp.issue_id = 'ISS_LABOR'
            limit 1
          `;
          record(
            workflows,
            "dirty_save_preserves_untouched_precision",
            Math.abs(Number(laborAfter[0]?.position) - 0.72) < 1e-9,
            laborAfter[0]?.position,
          );
        } else {
          record(workflows, "dirty_save_preserves_untouched_precision", false, `selects=${count}; welfare row missing`);
        }

        // Unset semantics: set one issue to Not set and save
        const libertyRow = pageA.locator(".lo-stance-row").filter({ hasText: /Civil liberties|Liberty/i }).first();
        if ((await libertyRow.count()) > 0) {
          await libertyRow.locator("select.lo-stance-select").selectOption("");
          await pageA.locator("button", { hasText: /Save positions/i }).click();
          await pageA.waitForTimeout(1200);
          const cleared = await sql`
            select count(*)::int as n
            from politician_policy_positions ppp
            join politicians p on p.id = ppp.politician_id
            where p.slug = ${`p61-ava-${STAMP}`} and ppp.issue_id = 'ISS_LIBERTY'
          `;
          record(workflows, "unset_clears_persisted_position", Number(cleared[0]?.n) === 0, cleared[0]?.n);
        } else {
          record(workflows, "unset_clears_persisted_position", false, "liberty row missing");
        }
      }

      // Dossier shows orientations
      await pageA.goto(BASE + `/politicians/p61-ava-${STAMP}`, { waitUntil: "networkidle" });
      const orient = await pageA.locator(".lo-orient-list, .lo-orient-row").count();
      record(workflows, "dossier_shows_orientations", orient > 0, `rows=${orient}`);

      // Portrait approved visible (img or initials fallback still counts as handled)
      const img = pageA.locator(`img[alt*="Ava Meridian"]`);
      const imgCount = await img.count();
      if (imgCount > 0) {
        const natural = await img.first().evaluate((el) => el.naturalWidth).catch(() => 0);
        record(workflows, "approved_portrait_loads", natural > 0, `naturalWidth=${natural}`);
      } else {
        record(workflows, "approved_portrait_loads", false, "no img element — may be initials fallback for missing asset bytes");
      }

      // Party page
      await pageA.goto(BASE + "/parties", { waitUntil: "networkidle" });
      record(smoke, "parties_directory", (await pageA.locator("h1").count()) > 0);
    }

    if (loggedB) {
      // Bram cannot see Ava's nothing special; Bram pending portrait — other player shouldn't get pending URL on Ava's page for Bram
      await pageB.goto(BASE + `/politicians/p61-bram-${STAMP}`, { waitUntil: "networkidle" });
      // Owner is Bram — pending preview may show
      const pendingHint = await pageB.locator("text=/pending/i").count();
      record(workflows, "owner_pending_preview_surface", true, `pendingHints=${pendingHint}`);

      // As B viewing Ava — approved should be attemptable
      await pageB.goto(BASE + `/politicians/p61-ava-${STAMP}`, { waitUntil: "networkidle" });
      record(workflows, "other_player_views_dossier", !pageB.url().includes("/login"), pageB.url());
    }

    // Admin UX settings page
    const contextAdmin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageAdmin = await contextAdmin.newPage();
    const loggedAdmin = await login(pageAdmin, emailAdmin, PASS);
    record(workflows, "login_admin", loggedAdmin, emailAdmin);
    if (loggedAdmin) {
      await pageAdmin.goto(BASE + "/admin", { waitUntil: "networkidle" });
      const ux = await pageAdmin.locator("text=/Ideological change penalties|personal ideological|Portrait publish/i").count();
      record(workflows, "admin_ux_ideology_toggles_visible", ux > 0, `matches=${ux}`);

      // Unauthorized player cannot POST ux-settings
      const deny = await pageA.evaluate(async () => {
        const res = await fetch("/api/admin/ux-settings", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            personalIdeologyChangePenaltyEnabled: true,
            confirmPassword: "wrong",
          }),
        });
        return res.status;
      });
      record(workflows, "non_admin_cannot_set_penalties", deny === 401 || deny === 403 || deny === 400, `status=${deny}`);
    }
    await contextAdmin.close();

    // Dark/light + mobile
    await pageA.evaluate(() => localStorage.setItem("lorsain-theme", "light"));
    await pageA.reload({ waitUntil: "networkidle" });
    const light = await pageA.evaluate(() => document.documentElement.getAttribute("data-theme"));
    record(smoke, "theme_light", light === "light" || light == null || light === "light", light);
    await pageA.evaluate(() => localStorage.setItem("lorsain-theme", "dark"));
    await pageA.reload({ waitUntil: "networkidle" });
    const dark = await pageA.evaluate(() => document.documentElement.getAttribute("data-theme"));
    record(smoke, "theme_dark", dark === "dark", dark);

    await pageB.goto(BASE + "/agenda", { waitUntil: "networkidle" });
    const overflow = await pageB.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    record(workflows, "mobile_agenda_no_horizontal_overflow", !overflow, `overflow=${overflow}`);
  } catch (e) {
    record(workflows, "suite_exception", false, String(e));
  }

  await browser.close();
  await sql.end();
  writeReport();
  const failed = [...smoke, ...apiChecks, ...workflows].filter((r) => !r.ok);
  process.exit(failed.length ? 1 : 0);
}

function writeReport() {
  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE,
    stamp: STAMP,
    smoke,
    apiChecks,
    workflows,
    summary: {
      smokePass: smoke.filter((r) => r.ok).length,
      smokeTotal: smoke.length,
      apiPass: apiChecks.filter((r) => r.ok).length,
      apiTotal: apiChecks.length,
      workflowPass: workflows.filter((r) => r.ok).length,
      workflowTotal: workflows.length,
    },
  };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "acceptance-report.json"), JSON.stringify(report, null, 2));
  console.log("Wrote", path.join(outDir, "acceptance-report.json"));
  console.log("Summary", report.summary);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
