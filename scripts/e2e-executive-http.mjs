#!/usr/bin/env node
/**
 * Authenticated HTTP executive lifecycle (Phase 4).
 * Requires running web server (BASE_URL) + DATABASE_URL.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const rel of [".env", "apps/web/.env"]) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] == null) process.env[m[1]] = m[2];
  }
}

const BASE = process.env.BASE_URL ?? process.env.E2E_BASE_URL ?? "http://127.0.0.1:3011";
const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain";

function jar() {
  const cookies = new Map();
  return {
    store(res) {
      const raw = res.headers.getSetCookie?.() ?? [];
      for (const c of raw) {
        const [pair] = c.split(";");
        const i = pair.indexOf("=");
        if (i > 0) cookies.set(pair.slice(0, i), pair.slice(i + 1));
      }
    },
    header() {
      return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    },
  };
}

async function api(j, method, urlPath, body) {
  const res = await fetch(BASE + urlPath, {
    method,
    headers: {
      "Content-Type": "application/json",
      Cookie: j.header(),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  j.store(res);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function main() {
  const sql = postgres(DATABASE_URL, { max: 2 });
  const stamp = Date.now();
  const j = jar();
  const steps = [];

  const reg = await api(j, "POST", "/api/auth/register", {
    username: `exec_${stamp}`,
    email: `exec_${stamp}@test.local`,
    password: "ExecHttpPass99!",
  });
  steps.push({ step: "register", ok: reg.status === 201 || reg.status === 200 });

  const create = await api(j, "POST", "/api/commands/create-politician", {
    fullName: `Exec HTTP ${stamp}`,
    birthYear: 1980,
    homeConstituencyId: "C001",
    background: "academic_adviser",
    partyId: "PARTY_LAB",
  });
  steps.push({
    step: "create_politician",
    ok: create.status < 400 || /already|owned/i.test(String(create.data.error ?? "")),
  });

  // Censure invent-tallies must be forbidden
  const invent = await api(j, "POST", "/api/executive/censure", {
    action: "resolve",
    motionId: "00000000-0000-0000-0000-000000000000",
    yes: 300,
    no: 0,
  });
  steps.push({
    step: "censure_invent_forbidden",
    ok: invent.status === 403 || invent.status === 401,
  });

  // Pages
  for (const p of [
    "/executive",
    "/executive/cabinet",
    "/executive/programme",
    "/executive/coalition",
    "/executive/campaigns",
    "/executive/succession",
    "/executive/ministry/finance",
    "/create",
    "/agenda",
  ]) {
    const res = await fetch(BASE + p, { headers: { Cookie: j.header() } });
    steps.push({ step: `page:${p}`, ok: res.status < 500 });
  }

  const president = await sql`
    select p.id from office_holders oh
    join offices o on o.id = oh.office_id
    join politicians p on p.id = oh.politician_id
    where o.office_type = 'president' and oh.vacated_at is null
    limit 1
  `;
  steps.push({ step: "president_exists", ok: Boolean(president[0]) });

  await sql.end({ timeout: 5 });

  const failed = steps.filter((s) => !s.ok);
  const out = {
    base: BASE,
    capturedAt: new Date().toISOString(),
    steps,
    passed: failed.length === 0,
  };
  const outPath = path.join(root, "docs/qa/phase4/executive-http.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  if (failed.length) {
    console.error("FAIL", failed);
    process.exit(1);
  }
  console.log("PASS e2e-executive-http");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
