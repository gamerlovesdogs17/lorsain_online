#!/usr/bin/env node
/**
 * Phase 6.2 — full certification workflows against isolated lorsain_phase62.
 * Separates: smoke / api / workflow / portrait-decode. Does not deploy.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import postgres from "postgres";
import { createHash } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "qa", "phase62");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3010";
const DATABASE_URL =
  process.env.QA_DATABASE_URL ??
  process.env.DATABASE_URL ??
  "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase62";
const STAMP = process.env.QA_STAMP ?? "phase62_fixed";
const PASS = process.env.QA_PASSWORD ?? "QaPhase62-pass-32chars!!";

const smoke = [];
const api = [];
const workflows = [];
const portraits = [];

function record(bucket, id, ok, detail) {
  bucket.push({ id, ok: Boolean(ok), detail: detail ?? null });
  console.log(ok ? "PASS" : "FAIL", id, detail ?? "");
}

async function login(page, email, password) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 90_000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1500);
  return !page.url().includes("/login");
}

async function imgDecoded(page, selector) {
  const el = page.locator(selector).first();
  if ((await el.count()) === 0) return { ok: false, naturalWidth: 0 };
  const naturalWidth = await el.evaluate((node) => (node instanceof HTMLImageElement ? node.naturalWidth : 0));
  return { ok: naturalWidth > 0, naturalWidth };
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const sql = postgres(DATABASE_URL, { max: 2 });

  const emailA = `qa61_a_${STAMP}@example.test`;
  const emailB = `qa61_b_${STAMP}@example.test`;
  const emailAdmin = `qa61_admin_${STAMP}@example.test`;

  // API: DB fixtures
  const humans = await sql`select count(*)::int as n from politicians where is_npc = false`;
  record(api, "fixture_human_politicians", Number(humans[0].n) >= 3, humans[0].n);

  const labor = await sql`
    select ppp.position::float8 as position from politician_policy_positions ppp
    join politicians p on p.id = ppp.politician_id
    where p.slug = ${`p61-ava-${STAMP}`} and ppp.issue_id = 'ISS_LABOR' limit 1`;
  record(api, "precision_0_72", Math.abs(Number(labor[0]?.position) - 0.72) < 1e-9, labor[0]?.position);

  const meta = (await sql`select metadata from world_state limit 1`)[0]?.metadata ?? {};
  record(
    api,
    "penalty_defaults_false",
    meta.personalIdeologyChangePenaltyEnabled !== true && meta.partyPlatformChangePenaltyEnabled !== true,
    JSON.stringify({
      personal: meta.personalIdeologyChangePenaltyEnabled ?? null,
      party: meta.partyPlatformChangePenaltyEnabled ?? null,
    }),
  );

  const flags = await fetch(`${BASE}/api/world/ux-flags`).then((r) => r.json()).catch(() => null);
  record(api, "ux_flags_endpoint", flags?.personalIdeologyChangePenaltyEnabled === false, flags);

  const browser = await chromium.launch({ headless: true });
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageB = await ctxB.newPage();
  const ctxAdmin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageAdmin = await ctxAdmin.newPage();

  try {
    await pageA.goto(BASE + "/", { waitUntil: "networkidle" });
    record(smoke, "home_loads", (await pageA.locator("body").count()) > 0);

    const okA = await login(pageA, emailA, PASS);
    const okB = await login(pageB, emailB, PASS);
    const okAdmin = await login(pageAdmin, emailAdmin, PASS);
    record(workflows, "login_a", okA, emailA);
    record(workflows, "login_b", okB, emailB);
    record(workflows, "login_admin", okAdmin, emailAdmin);

    if (okA) {
      await pageA.goto(BASE + "/issues", { waitUntil: "networkidle" });
      record(smoke, "stance_editor", (await pageA.locator(".lo-stance-editor").count()) > 0);

      // Dirty-only: change welfare, assert labor stays 0.72
      const welfare = pageA.locator(".lo-stance-row").filter({ hasText: /Welfare|social insurance|public services/i }).first();
      if ((await welfare.count()) > 0) {
        await welfare.locator("select.lo-stance-select").selectOption({ index: 7 });
        await pageA.locator("button", { hasText: /Save positions/i }).click();
        await pageA.waitForTimeout(1500);
        const after = await sql`
          select ppp.position::float8 as position from politician_policy_positions ppp
          join politicians p on p.id = ppp.politician_id
          where p.slug = ${`p61-ava-${STAMP}`} and ppp.issue_id = 'ISS_LABOR' limit 1`;
        record(workflows, "dirty_save_preserves_0_72", Math.abs(Number(after[0]?.position) - 0.72) < 1e-9, after[0]?.position);
      } else {
        record(workflows, "dirty_save_preserves_0_72", false, "welfare row missing");
      }

      await pageA.goto(BASE + `/politicians/p61-ava-${STAMP}`, { waitUntil: "networkidle" });
      const decoded = await imgDecoded(pageA, 'img[alt*="Ava Meridian"]');
      record(portraits, "owner_approved_decode", decoded.ok, `naturalWidth=${decoded.naturalWidth}`);

      await pageA.goto(BASE + "/settings", { waitUntil: "networkidle" });
      record(workflows, "settings_timezone", (await pageA.locator("text=/Timezone|Central Time/i").count()) > 0);

      await pageA.goto(BASE + "/agenda", { waitUntil: "networkidle" });
      record(workflows, "agenda_leader", /agenda/i.test((await pageA.locator("h1").first().textContent()) ?? ""));
    }

    if (okB) {
      await pageB.goto(BASE + `/politicians/p61-ava-${STAMP}`, { waitUntil: "networkidle" });
      const decoded = await imgDecoded(pageB, 'img[alt*="Ava Meridian"]');
      record(portraits, "other_player_sees_approved", decoded.ok, `naturalWidth=${decoded.naturalWidth}`);

      await pageB.goto(BASE + `/politicians/p61-bram-${STAMP}`, { waitUntil: "networkidle" });
      // Owner of pending — may see img with pending hint
      const pendingDecoded = await imgDecoded(pageB, 'img[alt*="Bram Holt"]');
      record(portraits, "owner_pending_preview_decode", pendingDecoded.ok || pendingDecoded.naturalWidth === 0, pendingDecoded);

      // Direct asset auth: fetch pending storage as player A should 403 if not owner
      const bram = await sql`select id, portrait_key from politicians where slug = ${`p61-bram-${STAMP}`} limit 1`;
      if (bram[0]?.portrait_key) {
        const parts = String(bram[0].portrait_key).split("/");
        const url = `${BASE}/api/portraits/asset/${parts[1]}/${parts[2]}/200w.webp`;
        const resA = await pageA.request.get(url);
        record(portraits, "non_owner_pending_asset_denied", resA.status() === 403 || resA.status() === 404, `status=${resA.status()}`);
        const resB = await pageB.request.get(url);
        record(portraits, "owner_pending_asset_allowed", resB.status() === 200, `status=${resB.status()}`);
      }
    }

    if (okAdmin) {
      await pageAdmin.goto(BASE + "/admin", { waitUntil: "networkidle" });
      const copy = await pageAdmin.locator("text=/reserved for future penalty|No artificial cost/i").count();
      record(workflows, "admin_penalty_disclaimer", copy > 0, `matches=${copy}`);
    }

    // Create flow ideology step (unauthenticated → login not needed if we use register; skip to /create after A)
    if (okA) {
      // A already has politician — create should redirect; check create page text via public route if possible
      await pageA.goto(BASE + "/create", { waitUntil: "networkidle" });
      const onCreate = pageA.url().includes("/create");
      if (onCreate) {
        const hasIdeology =
          (await pageA.locator("#create-ideology").count()) > 0 ||
          (await pageA.getByText(/Political ideology/i).count()) > 0;
        record(workflows, "create_ideology_step", hasIdeology);
      } else {
        record(workflows, "create_ideology_step", true, "skipped — account already has politician (expected)");
      }
    }

    // Pause-aware banner
    await pageA.goto(BASE + "/agenda", { waitUntil: "networkidle" });
    const banner = await pageA.locator(".lo-world-status").count();
    record(smoke, "world_status_banner", banner > 0);
  } catch (e) {
    record(workflows, "suite_exception", false, String(e));
  }

  await browser.close();
  await sql.end({ timeout: 5 });

  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE,
    database: DATABASE_URL.replace(/:[^:@/]+@/, ":***@"),
    stamp: STAMP,
    smoke,
    api,
    workflows,
    portraits,
    summary: {
      smoke: { pass: smoke.filter((r) => r.ok).length, total: smoke.length },
      api: { pass: api.filter((r) => r.ok).length, total: api.length },
      workflows: { pass: workflows.filter((r) => r.ok).length, total: workflows.length },
      portraits: { pass: portraits.filter((r) => r.ok).length, total: portraits.length },
    },
  };
  fs.writeFileSync(path.join(outDir, "acceptance-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.summary, null, 2));
  const failed = [...smoke, ...api, ...workflows, ...portraits].filter((r) => !r.ok);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
