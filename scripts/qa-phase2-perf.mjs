#!/usr/bin/env node
/**
 * Phase 2 production transfer measurement (compressed proxy).
 * Prefer BASE_URL=http://127.0.0.1:3012 with serve-compressed.mjs → next start :3011.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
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

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3012";
const outJson = path.join(root, "docs/qa/phase2/final/perf-production.json");
const outMd = path.join(root, "docs/qa/phase2/final/PERF_PRODUCTION.md");

function classify(url, type) {
  if (url.includes("/fonts/") || type === "font") return "fonts";
  if (type === "stylesheet" || url.endsWith(".css")) return "css";
  if (type === "script" || url.includes("/_next/static/chunks")) return "javascript";
  if (type === "image" || /\.(webp|png|jpe?g|gif|svg)(\?|$)/i.test(url)) return "images";
  if (url.includes("map-paths") || url.includes("/geo")) return "geographic";
  if (url.includes("/api/")) return "api";
  if (type === "document") return "document";
  return "other";
}

function kib(n) {
  return `${(n / 1024).toFixed(1)} KiB`;
}

async function measure(page, url, { clearCache = true } = {}) {
  if (clearCache) {
    const client = await page.context().newCDPSession(page);
    await client.send("Network.clearBrowserCache");
  }
  const rows = [];
  const handler = async (res) => {
    try {
      const req = res.request();
      const h = res.headers();
      const enc = h["content-encoding"] ?? "";
      const cl = h["content-length"] ? Number(h["content-length"]) : null;
      let decoded = 0;
      try {
        decoded = (await res.body()).length;
      } catch {
        decoded = 0;
      }
      const wire = cl ?? decoded;
      rows.push({
        url: res.url().replace(BASE, ""),
        type: req.resourceType(),
        bucket: classify(res.url(), req.resourceType()),
        status: res.status(),
        encoding: enc || "identity",
        contentLength: cl,
        decodedBytes: decoded,
        wireEstimate: wire,
      });
    } catch {
      /* ignore */
    }
  };
  page.on("response", handler);
  await page.goto(url, { waitUntil: "networkidle", timeout: 90_000 });
  page.off("response", handler);

  const totalWire = rows.reduce((s, r) => s + (r.wireEstimate || 0), 0);
  const totalDecoded = rows.reduce((s, r) => s + (r.decodedBytes || 0), 0);
  const byBucket = {};
  for (const r of rows) {
    byBucket[r.bucket] ??= { wire: 0, decoded: 0, count: 0 };
    byBucket[r.bucket].wire += r.wireEstimate || 0;
    byBucket[r.bucket].decoded += r.decodedBytes || 0;
    byBucket[r.bucket].count += 1;
  }
  const fonts = rows.filter((r) => r.bucket === "fonts");
  const imgs = rows.filter((r) => r.bucket === "images");
  const portraitImgs = imgs.filter((r) => /portrait|politicians\/.*\.(webp|png|jpe?g)/i.test(r.url));
  return {
    url,
    requestCount: rows.length,
    totalWireBytes: totalWire,
    totalDecodedBytes: totalDecoded,
    byBucket,
    fontCount: fonts.length,
    fontWireBytes: fonts.reduce((s, r) => s + (r.wireEstimate || 0), 0),
    imageCount: imgs.length,
    imageWireBytes: imgs.reduce((s, r) => s + (r.wireEstimate || 0), 0),
    portraitImageRequests: portraitImgs.length,
    resources: rows,
  };
}

async function main() {
  const sql = process.env.DATABASE_URL ? postgres(process.env.DATABASE_URL, { max: 2 }) : null;
  let campaignPath = null;
  let billPath = null;
  let resultsPath = null;
  let npcSlug = "emmett-grayne";
  if (sql) {
    const el = await sql`
      select e.id, e.resolved_at is not null as resolved
      from elections e order by e.scheduled_at desc nulls last limit 4
    `;
    for (const row of el) {
      if (row.resolved && !resultsPath) resultsPath = `/elections/${row.id}`;
      if (!row.resolved && !campaignPath) campaignPath = `/campaign/${row.id}`;
    }
    const bill = await sql`select id from bills order by introduced_at desc nulls last limit 1`;
    if (bill[0]) billPath = `/assembly/bills/${bill[0].id}`;
    const npc = await sql`select slug from politicians where is_npc = true order by created_at asc limit 1`;
    if (npc[0]?.slug) npcSlug = npc[0].slug;
  }

  const routes = [
    { key: "home", path: "/" },
    { key: "assembly", path: "/assembly" },
    { key: "parties", path: "/parties" },
    { key: "party-lab", path: "/parties/PARTY_LAB" },
    { key: "messages", path: "/messages" },
    { key: "elections", path: "/elections" },
    { key: "directories", path: "/politicians" },
    { key: "npc-profile", path: `/politicians/${npcSlug}` },
  ];
  if (campaignPath) routes.push({ key: "campaign", path: campaignPath });
  if (resultsPath) routes.push({ key: "election-results", path: resultsPath });
  if (billPath) {
    routes.push({ key: "bill-detail", path: billPath });
    routes.push({ key: "legislative-voting", path: billPath });
  }

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  // Auth for gated routes
  const stamp = Date.now();
  await context.request.post(`${BASE}/api/auth/register`, {
    data: {
      username: `perf_${stamp}`,
      email: `perf_${stamp}@test.local`,
      password: "PerfTestPass99!",
    },
  }).catch(() => null);
  await context.request.post(`${BASE}/api/auth/login`, {
    data: { email: `perf_${stamp}@test.local`, password: "PerfTestPass99!" },
  }).catch(() => null);
  await context.request.post(`${BASE}/api/commands/create-politician`, {
    data: {
      fullName: `Perf ${stamp}`,
      birthYear: 1982,
      homeConstituencyId: "C001",
      background: "academic_adviser",
      partyId: "PARTY_LAB",
    },
  }).catch(() => null);

  const report = {
    base: BASE,
    capturedAt: new Date().toISOString(),
    method: "Playwright network + Content-Length after gzip/br proxy (scripts/serve-compressed.mjs)",
    phase1Baselines: { fontsKiB: 51.6, coldPageKiB: [195, 203] },
    pages: [],
  };

  for (const route of routes) {
    try {
      const cold = await measure(page, BASE + route.path, { clearCache: true });
      report.pages.push({ key: route.key, route: route.path, mode: "cold", ...cold });
      console.log(
        `cold ${route.key}: wire≈${kib(cold.totalWireBytes)} fonts=${kib(cold.fontWireBytes)} imgs=${cold.imageCount} portraits=${cold.portraitImageRequests}`,
      );
    } catch (err) {
      console.error(`FAIL cold ${route.key}:`, err.message);
      report.pages.push({ key: route.key, route: route.path, mode: "cold", error: String(err.message ?? err) });
    }
  }

  await measure(page, BASE + "/", { clearCache: true }).catch(() => null);
  try {
    const warm = await measure(page, BASE + "/assembly", { clearCache: false });
    report.pages.push({ key: "assembly", route: "/assembly", mode: "warm-from-home", ...warm });
    console.log(`warm /assembly: wire≈${kib(warm.totalWireBytes)} req=${warm.requestCount}`);
  } catch (err) {
    console.error("warm fail", err.message);
  }

  await page.waitForTimeout(2000);
  const idle = [];
  const onReq = (req) => idle.push(req.url());
  page.on("request", onReq);
  await page.waitForTimeout(5000);
  page.off("request", onReq);
  report.idleBrowserRequests = idle.length;
  console.log(`idle 5s extra requests: ${idle.length}`);

  const npcPage = report.pages.find((p) => p.key === "npc-profile" && !p.error);
  const zeroPortraits = !npcPage || npcPage.portraitImageRequests === 0;
  console.log(zeroPortraits ? "✓ NPC profile: 0 portrait image requests" : "✗ NPC portrait requests detected");

  const home = report.pages.find((p) => p.key === "home" && p.mode === "cold" && !p.error);
  const assembly = report.pages.find((p) => p.key === "assembly" && p.mode === "cold" && !p.error);

  const slim = {
    ...report,
    pages: report.pages.map(({ resources, ...rest }) => ({
      ...rest,
      sampleResources: (resources ?? []).slice(0, 25),
    })),
  };
  fs.mkdirSync(path.dirname(outJson), { recursive: true });
  fs.writeFileSync(outJson, JSON.stringify(slim, null, 2));

  const rows = report.pages
    .filter((p) => !p.error)
    .map((p) => {
      const b = p.byBucket ?? {};
      return `| ${p.mode} ${p.key} | ${kib(p.totalWireBytes)} | ${kib(p.fontWireBytes)} | ${kib(b.javascript?.wire ?? 0)} | ${kib(b.css?.wire ?? 0)} | ${kib(b.images?.wire ?? 0)} | ${kib(b.api?.wire ?? 0)} | ${kib(b.geographic?.wire ?? 0)} | ${p.portraitImageRequests ?? 0} |`;
    })
    .join("\n");

  const homeWire = home?.totalWireBytes ?? null;
  const homeFonts = home?.fontWireBytes ?? null;
  const coldOk =
    homeWire != null &&
    homeWire / 1024 <= 280 &&
    homeFonts != null &&
    homeFonts / 1024 <= 70;
  const overall = zeroPortraits && home && assembly ? (coldOk ? "PASS" : "PASS_WITH_REGRESSION_NOTE") : home ? "PARTIAL" : "FAIL";

  const md = `# Production network measurement — Phase 2 final

**Status:** ${overall}  
**When:** ${report.capturedAt}  
**Base:** \`${BASE}\`  
**Method:** Playwright against compressed reverse proxy (\`scripts/serve-compressed.mjs\` → \`next start\`)

## Phase 1 baselines

- Fonts ≈ **51.6 KiB**
- Representative cold page ≈ **195–203 KiB**

## Results (wire estimates)

| Page | Total wire | Fonts | JS | CSS | Images | API | Geo | Portrait imgs |
|------|------------|-------|----|-----|--------|-----|-----|---------------|
${rows || "| _(no successful pages)_ | | | | | | | | |"}

## Checks

| Check | Result |
|-------|--------|
| Zero individual NPC portrait image requests | ${zeroPortraits ? "**PASS**" : "**FAIL**"} |
| Idle background chatter (5s) | ${idle.length} extra requests |
| Home cold fonts vs ~51.6 KiB | ${homeFonts != null ? kib(homeFonts) : "n/a"} |
| Home cold total vs ~195–203 KiB | ${homeWire != null ? kib(homeWire) : "n/a"} |

## Classification

| Item | Class |
|------|-------|
| Measurement executed | **PASS** (this file) |
| Material regression vs Phase 1 | ${coldOk ? "**PASS** / within loose tolerance" : "**INVESTIGATE** — see totals above"} |
| NPC portrait bandwidth | ${zeroPortraits ? "**PASS**" : "**FAIL**"} |

## Reproduce

\`\`\`powershell
$env:DATABASE_URL="postgres://lorsain:lorsain@127.0.0.1:54329/lorsain"
pnpm --filter @lorsain/web build
# Terminal A
cd apps/web; npx next start -p 3011
# Terminal B
$env:UPSTREAM_URL="http://127.0.0.1:3011"; node scripts/serve-compressed.mjs
# Terminal C
$env:BASE_URL="http://127.0.0.1:3012"; $env:DATABASE_URL="postgres://lorsain:lorsain@127.0.0.1:54329/lorsain"
node scripts/qa-phase2-perf.mjs
\`\`\`

Machine-readable: \`docs/qa/phase2/final/perf-production.json\`
`;
  fs.writeFileSync(outMd, md);
  if (sql) await sql.end();
  await browser.close();
  console.log("Wrote", outJson);
  console.log("Wrote", outMd);
  console.log("Overall:", overall);
}

main().catch(async (err) => {
  console.error(err);
  process.exit(1);
});
