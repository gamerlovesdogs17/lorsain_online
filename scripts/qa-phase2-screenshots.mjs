#!/usr/bin/env node
/**
 * Phase 2 visual QA — populated Concept D routes at required viewports.
 * Requires Next on E2E_BASE_URL (default http://127.0.0.1:3010) and DATABASE_URL.
 */
import { chromium } from "playwright";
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

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3010";
const outDir = path.join(root, "docs", "qa", "phase2");
fs.mkdirSync(outDir, { recursive: true });

const viewports = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "834x1194", width: 834, height: 1194 },
  { name: "390x844", width: 390, height: 844 },
  { name: "360x800", width: 360, height: 800 },
];

const sql = postgres(process.env.DATABASE_URL, { max: 2 });
const stamp = Date.now();

async function ensureSession(page) {
  const email = `qa_p2_${stamp}@test.local`;
  const password = "QaPhase2Pass99!";
  const username = `qa_p2_${stamp}`;
  await page.goto(`${BASE}/register`, { waitUntil: "domcontentloaded" });
  await page.fill('input[name="username"], #username, input[type="text"]', username).catch(() => {});
  // Prefer API bootstrap for reliability
  const jar = [];
  const reg = await page.request.post(`${BASE}/api/auth/register`, {
    data: { username, email, password },
  });
  if (!reg.ok()) {
    await page.request.post(`${BASE}/api/auth/login`, { data: { email, password } });
  }
  await page.request.post(`${BASE}/api/commands/create-politician`, {
    data: {
      fullName: `QA Phase2 ${stamp}`,
      birthYear: 1980,
      homeConstituencyId: "C001",
      background: "journalist_communicator",
      partyId: "PARTY_LAB",
    },
  });
  // Attach cookies from context request storage
  await page.goto(`${BASE}/agenda`, { waitUntil: "networkidle" });
}

const routes = [
  { key: "agenda", path: "/agenda" },
  { key: "parties", path: "/parties" },
  { key: "party-lab", path: "/parties/PARTY_LAB" },
  { key: "messages", path: "/messages" },
  { key: "elections", path: "/elections" },
];

async function main() {
  // Prefer an existing election for campaign/results shots
  const el = await sql`
    select e.id, e.resolved_at is not null as resolved
    from elections e order by e.scheduled_at desc limit 1
  `;
  if (el[0]) {
    routes.push({ key: "campaign", path: `/campaign/${el[0].id}` });
  }
  const pol = await sql`
    select slug from politicians where is_npc = false order by created_at desc nulls last limit 1
  `;
  if (pol[0]?.slug) {
    routes.push({ key: "politician", path: `/politicians/${pol[0].slug}` });
  }

  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();

  // Login via API into context
  const email = `qa_shot_${stamp}@test.local`;
  const password = "QaPhase2Pass99!";
  const username = `qa_shot_${stamp}`;
  let res = await context.request.post(`${BASE}/api/auth/register`, {
    data: { username, email, password },
  });
  if (!res.ok()) {
    await context.request.post(`${BASE}/api/auth/login`, { data: { email, password } });
  }
  await context.request.post(`${BASE}/api/commands/create-politician`, {
    data: {
      fullName: `Shot Politician ${stamp}`,
      birthYear: 1978,
      homeConstituencyId: "C002",
      background: "academic_adviser",
      partyId: "PARTY_CR",
    },
  });

  const manifest = [];
  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const route of routes) {
      await page.goto(`${BASE}${route.path}`, { waitUntil: "networkidle", timeout: 60000 });
      await page.waitForTimeout(350);
      const overflow = await page.evaluate(() => {
        const w = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
        return {
          scrollW: w,
          clientW: document.documentElement.clientWidth,
          overflow: w > document.documentElement.clientWidth + 2,
        };
      });
      const file = path.join(outDir, `${route.key}-${vp.name}.png`);
      await page.screenshot({ path: file, fullPage: true });
      manifest.push({ route: route.key, viewport: vp.name, file, ...overflow });
      console.log(`${route.key}@${vp.name} overflow=${overflow.overflow}`);
    }
  }

  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
  await browser.close();
  await sql.end();
  console.log(`Screenshots → ${outDir}`);
}

main().catch(async (err) => {
  console.error(err);
  await sql.end().catch(() => undefined);
  process.exit(1);
});
