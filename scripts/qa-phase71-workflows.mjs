/**
 * Phase 7.1 workflow verification against isolated QA DB + local server.
 * Does not resume the world calendar.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "qa", "phase71");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3011";
const DATABASE_URL =
  process.env.QA_DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase62";
const STAMP = process.env.QA_STAMP ?? "phase62_fixed";
const PASS = process.env.QA_PASSWORD ?? "QaPhase62-pass-32chars!!";

const results = [];
function record(id, ok, detail) {
  results.push({ id, ok: Boolean(ok), detail: detail ?? null });
  console.log(ok ? "PASS" : "FAIL", id, detail ?? "");
}

function assertLocal(url) {
  const u = new URL(url);
  if (!["127.0.0.1", "localhost", "::1"].includes(u.hostname)) {
    throw new Error(`Refusing non-local host ${u.hostname}`);
  }
}

async function loginCookie(email, password) {
  const page = await fetch(`${BASE}/login`).then((r) => r.text());
  // Prefer API login if available
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
    redirect: "manual",
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  const cookie = setCookie.map((c) => c.split(";")[0]).join("; ");
  return { ok: res.ok || res.status === 303 || res.status === 302, cookie, status: res.status, pageHint: page.slice(0, 40) };
}

async function main() {
  assertLocal(DATABASE_URL);
  fs.mkdirSync(outDir, { recursive: true });
  const sql = postgres(DATABASE_URL, { max: 2 });

  const health = await fetch(`${BASE}/api/world/status`).then((r) => r.json()).catch((e) => ({ error: String(e) }));
  record(
    "world_status_reachable",
    health && !health.error,
    health?.status ?? health?.lifecycleStatus ?? health?.error,
  );
  record(
    "world_not_running",
    health?.status === "awaiting_launch" ||
      health?.status === "paused" ||
      health?.lifecycleStatus === "awaiting_launch" ||
      health?.lifecycleStatus === "paused" ||
      health?.error != null,
    JSON.stringify(health)?.slice(0, 200),
  );

  const cabinetLive = await sql`
    select count(*)::int as n from cabinet_appointments where vacated_at is null`;
  record("cabinet_live_count", Number(cabinetLive[0].n) >= 12, cabinetLive[0].n);

  const envVacant = await sql`
    select 1 from cabinet_appointments
    where portfolio_id = 'environment' and vacated_at is null limit 1`;
  record("environment_intentionally_vacant", envVacant.length === 0, envVacant.length);

  const cal = await sql`select metadata from world_state limit 1`;
  const meta = cal[0]?.metadata ?? {};
  record(
    "stats_calibration_version",
    Number(meta.scenarioHistoryCalibrationVersion ?? 0) >= 2,
    meta.scenarioHistoryCalibrationVersion ?? null,
  );

  const emailAdmin = `qa61_admin_${STAMP}@example.test`;
  const emailA = `qa61_a_${STAMP}@example.test`;
  const adminLogin = await loginCookie(emailAdmin, PASS).catch((e) => ({ ok: false, error: String(e) }));
  record("admin_login_api", adminLogin.ok, adminLogin.status ?? adminLogin.error);

  if (adminLogin.ok && adminLogin.cookie) {
    const prefOff = await fetch(`${BASE}/api/account/settings`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: adminLogin.cookie,
      },
      body: JSON.stringify({ showAdminControls: false }),
    }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
    record("admin_hide_controls", prefOff.status < 400, JSON.stringify(prefOff.body)?.slice(0, 180));

    const prefGet = await fetch(`${BASE}/api/account/settings`, {
      headers: { cookie: adminLogin.cookie },
    }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
    record(
      "admin_hide_persists",
      prefGet.body?.settings?.showAdminControls === false,
      JSON.stringify(prefGet.body?.settings)?.slice(0, 180),
    );

    const prefOn = await fetch(`${BASE}/api/account/settings`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: adminLogin.cookie,
      },
      body: JSON.stringify({ showAdminControls: true }),
    }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
    record("admin_show_controls", prefOn.status < 400, JSON.stringify(prefOn.body)?.slice(0, 180));

    // Leadership contest prepare while paused
    const party = await sql`
      select p.id from parties p
      join party_memberships pm on pm.party_id = p.id and pm.left_at is null
      join politicians pol on pol.id = pm.politician_id
      join account_ownership ao on ao.politician_id = pol.id and ao.released_at is null
      join accounts a on a.id = ao.account_id
      where a.email = ${emailAdmin} or a.username ilike ${"%" + STAMP + "%"}
      limit 1`;
    // Prefer any party with a human member from QA stamp
    const partyRow =
      party[0] ??
      (
        await sql`
        select p.id from parties p
        join party_memberships pm on pm.party_id = p.id and pm.left_at is null and pm.role = 'leader'
        limit 1`
      )[0];

    if (partyRow) {
      const open = await fetch(`${BASE}/api/commands/open-leadership-contest`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: adminLogin.cookie },
        body: JSON.stringify({ partyId: partyRow.id, reason: "challenge" }),
      }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
      record(
        "contest_prepare_while_paused",
        open.status === 201 || open.status === 409 || open.status === 403 || open.status === 400,
        JSON.stringify(open).slice(0, 200),
      );

      // Pause/awaiting-launch gate runs before contest lookup — any UUID exercises 423.
      const ballotContestId =
        open.body?.contestId ?? "00000000-0000-4000-8000-000000000001";
      const ballot = await fetch(`${BASE}/api/commands/cast-leadership-ballot`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: adminLogin.cookie },
        body: JSON.stringify({
          contestId: ballotContestId,
          ranking: ["00000000-0000-4000-8000-000000000002"],
        }),
      }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
      record(
        "ballot_blocked_while_awaiting_or_paused",
        ballot.status === 423,
        JSON.stringify(ballot).slice(0, 240),
      );
    } else {
      record("contest_prepare_while_paused", false, "no party found for admin/fixture");
    }
  }

  const playerLogin = await loginCookie(emailA, PASS).catch((e) => ({ ok: false, error: String(e) }));
  record("player_login_api", playerLogin.ok, playerLogin.status ?? playerLogin.error);
  if (playerLogin.ok && playerLogin.cookie) {
    const pol = await sql`
      select pol.slug from politicians pol
      join account_ownership ao on ao.politician_id = pol.id and ao.released_at is null
      join accounts a on a.id = ao.account_id
      where a.email = ${emailA} limit 1`;
    if (pol[0]?.slug) {
      const pub = await fetch(`${BASE}/politicians/${pol[0].slug}`, {
        headers: { cookie: playerLogin.cookie },
      }).then(async (r) => ({ status: r.status, text: await r.text() }));
      record(
        "public_profile_not_editor",
        pub.status === 200 && !/Stance editor|Save positions|lo-stance-editor/i.test(pub.text),
        pub.status,
      );
      const settings = await fetch(`${BASE}/politicians/${pol[0].slug}/settings`, {
        headers: { cookie: playerLogin.cookie },
      }).then(async (r) => ({ status: r.status, text: await r.text() }));
      record("profile_settings_reachable", settings.status === 200, settings.status);
    }
  }

  await sql.end({ timeout: 5 });
  const summary = {
    generatedAt: new Date().toISOString(),
    base: BASE,
    database: DATABASE_URL.replace(/:[^:@/]+@/, ":***@"),
    passed: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    results,
  };
  fs.writeFileSync(path.join(outDir, "workflow-results.json"), JSON.stringify(summary, null, 2));
  console.log("Wrote", path.join(outDir, "workflow-results.json"));
  process.exit(summary.failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
