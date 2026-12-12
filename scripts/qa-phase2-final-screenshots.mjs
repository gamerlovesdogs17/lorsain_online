#!/usr/bin/env node
/**
 * Phase 2 final visual QA — populated Concept D routes at required viewports.
 * Writes to docs/qa/phase2/final/ with a screenshot manifest.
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
const outDir = path.join(root, "docs", "qa", "phase2", "final", "screenshots");
fs.mkdirSync(outDir, { recursive: true });

const viewports = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "834x1194", width: 834, height: 1194 },
  { name: "390x844", width: 390, height: 844 },
  { name: "360x800", width: 360, height: 800 },
];

const sql = postgres(process.env.DATABASE_URL, { max: 3 });
const stamp = Date.now();

async function main() {
  const routes = [
    { key: "agenda", path: "/agenda", state: "populated-agenda" },
    { key: "assembly", path: "/assembly", state: "live-assembly" },
    { key: "parties", path: "/parties", state: "party-directory" },
    { key: "party-lab", path: "/parties/PARTY_LAB", state: "political-party" },
    { key: "messages", path: "/messages", state: "populated-messaging" },
    { key: "elections", path: "/elections", state: "elections-index" },
    { key: "bills", path: "/assembly/bills", state: "bill-introduction" },
  ];

  const el = await sql`
    select e.id, e.resolved_at is not null as resolved
    from elections e order by e.scheduled_at desc nulls last limit 2
  `;
  for (const row of el) {
    if (row.resolved) {
      routes.push({ key: "election-results", path: `/elections/${row.id}`, state: "resolved-election" });
    } else {
      routes.push({ key: "campaign", path: `/campaign/${row.id}`, state: "active-campaign" });
    }
  }

  const bill = await sql`
    select id, status from bills order by introduced_at desc nulls last limit 8
  `;
  const byStatus = Object.fromEntries(bill.map((b) => [b.status, b]));
  const pick =
    byStatus.enacted ||
    byStatus.returned ||
    byStatus.override_voting ||
    byStatus.voting ||
    byStatus.passed_assembly ||
    byStatus.floor ||
    byStatus.in_committee ||
    bill[0];
  if (pick) {
    routes.push({
      key: "bill-document",
      path: `/assembly/bills/${pick.id}`,
      state: `bill-${pick.status}`,
    });
  }
  for (const want of ["returned", "override_voting", "enacted", "voting", "in_committee"]) {
    const b = byStatus[want];
    if (b && (!pick || b.id !== pick.id)) {
      routes.push({ key: `bill-${want}`, path: `/assembly/bills/${b.id}`, state: want });
    }
  }

  const human = await sql`
    select slug from politicians where is_npc = false order by created_at desc nulls last limit 1
  `;
  if (human[0]?.slug) {
    routes.push({ key: "profile-human", path: `/politicians/${human[0].slug}`, state: "human-politician" });
  }
  const npc = await sql`
    select slug from politicians where is_npc = true order by created_at asc limit 1
  `;
  if (npc[0]?.slug) {
    routes.push({ key: "profile-npc", path: `/politicians/${npc[0].slug}`, state: "npc-politician" });
  }

  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();

  const email = `qa_final_${stamp}@test.local`;
  const password = "QaPhase2Pass99!";
  const username = `qa_final_${stamp}`;
  let res = await context.request.post(`${BASE}/api/auth/register`, {
    data: { username, email, password },
  });
  if (!res.ok()) {
    await context.request.post(`${BASE}/api/auth/login`, { data: { email, password } });
  }
  await context.request.post(`${BASE}/api/commands/create-politician`, {
    data: {
      fullName: `Final QA ${stamp}`,
      birthYear: 1979,
      homeConstituencyId: "C003",
      background: "academic_adviser",
      partyId: "PARTY_LAB",
    },
  });

  const manifest = [];
  // Capture primary viewport set for every route; full cross-product for core screens only
  const core = new Set(["agenda", "assembly", "campaign", "messages", "bill-document", "party-lab"]);
  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const route of routes) {
      if (!core.has(route.key) && vp.name !== "1440x900" && vp.name !== "390x844") continue;
      try {
        await page.goto(`${BASE}${route.path}`, { waitUntil: "networkidle", timeout: 60000 });
        await page.waitForTimeout(400);
        const metrics = await page.evaluate(() => {
          const w = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
          return {
            scrollW: w,
            clientW: document.documentElement.clientWidth,
            overflow: w > document.documentElement.clientWidth + 2,
            title: document.title,
          };
        });
        const fileName = `${route.key}-${vp.name}.png`;
        const file = path.join(outDir, fileName);
        await page.screenshot({ path: file, fullPage: true });
        manifest.push({
          route: route.key,
          path: route.path,
          state: route.state,
          viewport: vp.name,
          file: path.relative(root, file).replaceAll("\\", "/"),
          ...metrics,
        });
        console.log(`${route.key}@${vp.name} overflow=${metrics.overflow}`);
      } catch (err) {
        console.error(`FAIL ${route.key}@${vp.name}:`, err.message);
        manifest.push({
          route: route.key,
          path: route.path,
          state: route.state,
          viewport: vp.name,
          error: String(err.message ?? err),
        });
      }
    }
  }

  const manifestPath = path.join(root, "docs", "qa", "phase2", "final", "screenshot-manifest.json");
  fs.writeFileSync(manifestPath, JSON.stringify({ generatedAt: new Date().toISOString(), base: BASE, manifest }, null, 2));
  await browser.close();
  await sql.end();
  console.log(`Screenshots → ${outDir}`);
  console.log(`Manifest → ${manifestPath}`);
}

main().catch(async (err) => {
  console.error(err);
  await sql.end().catch(() => undefined);
  process.exit(1);
});
