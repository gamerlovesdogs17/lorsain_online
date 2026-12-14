import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { spawnSync } from "node:child_process";

const BASE = process.env.BASE || "http://127.0.0.1:3011";
const PASS = "Phase10-Auth-pass-32chars!!";
const BEFORE = path.resolve("docs/phase10/visual-evidence/returning-player/before");
const AFTER = path.resolve("docs/phase10/visual-evidence/returning-player/after");
fs.mkdirSync(BEFORE, { recursive: true });
fs.mkdirSync(AFTER, { recursive: true });

const sql = postgres("postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase10", { max: 1 });

async function worldSnap() {
  const ws = await sql`
    select game_date, tick_index from world_state limit 1
  `;
  const bills = await sql`select count(*)::int as n from bills`;
  const audits = await sql`select count(*)::int as n from audit_log`;
  return { world: ws[0], bills: bills[0].n, auditLog: audits[0].n };
}

async function shotBundle(dir, tag) {
  const browser = await chromium.launch({ headless: true });
  const page = await (
    await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  ).newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.locator('input[type="email"]').fill("p10-a-p10auth@example.local");
  await page.locator('input[type="password"]').fill(PASS);
  await page.locator('button[type="submit"]').click();
  await page.waitForTimeout(1000);
  await page.goto(`${BASE}/agenda`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  const skip = page.getByRole("button", { name: /Skip/i });
  if (await skip.count()) await skip.first().click();
  const meta = await page.evaluate(() => ({
    statusText: document.body.innerText.match(/In-game[^\n]{0,80}/)?.[0] ?? null,
    standing: [...document.querySelectorAll(".lo-desk-stat")].map((el) => el.innerText),
    titles: [...document.querySelectorAll(".lo-agenda-title")]
      .slice(0, 8)
      .map((el) => el.textContent?.trim()),
  }));
  fs.writeFileSync(path.join(dir, `${tag}-meta.json`), JSON.stringify(meta, null, 2));
  await page.screenshot({ path: path.join(dir, `${tag}-agenda.png`), fullPage: true });
  await page.goto(`${BASE}/news`, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(dir, `${tag}-news.png`), fullPage: true });
  await browser.close();
}

const phase = process.argv[2] || "all";

if (phase === "before" || phase === "all") {
  const snap = await worldSnap();
  fs.writeFileSync(path.join(BEFORE, "world-state.json"), JSON.stringify(snap, null, 2));
  console.log("BEFORE", snap);
  await shotBundle(BEFORE, "01");
}

if (phase === "advance" || phase === "all") {
  console.log("advancing 1 month…");
  const r = spawnSync(
    "pnpm",
    ["--filter", "@lorsain/db", "sim:headless", "--", "--months=1", "--seed=p10return2", "--autonomy=standard"],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase10",
      },
      encoding: "utf8",
      shell: true,
    },
  );
  console.log(r.stdout?.slice(-800));
  if (r.status) console.error(r.stderr?.slice(-800));
}

if (phase === "after" || phase === "all") {
  // Rebuild not required for DB-only advance; pages are dynamic.
  const snap = await worldSnap();
  fs.writeFileSync(path.join(AFTER, "world-state.json"), JSON.stringify(snap, null, 2));
  console.log("AFTER", snap);
  await shotBundle(AFTER, "02");
}

await sql.end();
console.log("done");
