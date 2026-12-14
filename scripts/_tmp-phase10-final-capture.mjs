/**
 * Phase 10 final production-build evidence captures (port 3011).
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { assertStylesReady, gotoStyled } from "./lib/visual-smoke-gate.mjs";

const BASE = process.env.LORSAIN_EVIDENCE_BASE || "http://127.0.0.1:3011";
const PASS = process.env.QA_PASSWORD || "Phase10-Auth-pass-32chars!!";
const REV = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
const ROOT = path.resolve("docs/phase10/visual-evidence/final-production");
const dirs = {
  deskL: path.join(ROOT, "desktop-light"),
  deskD: path.join(ROOT, "desktop-dark"),
  mobL: path.join(ROOT, "mobile-light"),
  mobD: path.join(ROOT, "mobile-dark"),
  auth: path.join(ROOT, "authenticated"),
  returnB: path.join(ROOT, "returning-player", "before"),
  returnA: path.join(ROOT, "returning-player", "after"),
};
for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });

const manifest = [];
function record(meta) {
  manifest.push({ ...meta, revision: REV, buildMode: "production", capturedAt: new Date().toISOString() });
}

async function shot(page, dir, name, meta) {
  const desktop = (page.viewportSize()?.width ?? 1440) >= 768;
  await assertStylesReady(page, { desktop });
  const fp = path.join(dir, `${name}.png`);
  await page.screenshot({ path: fp, fullPage: true });
  record({ file: path.relative(process.cwd(), fp).replace(/\\/g, "/"), ...meta });
  console.log("shot", name);
}

async function login(page, email) {
  const desktop = (page.viewportSize()?.width ?? 1440) >= 768;
  await gotoStyled(page, `${BASE}/login`, { desktop });
  await page.locator('input[type="email"]').first().fill(email);
  await page.locator('input[type="password"]').first().fill(PASS);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(600);
}

const browser = await chromium.launch({ headless: true });

async function captureTheme(theme, deskDir, mobDir) {
  const desk = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await desk.newPage();
  await page.addInitScript((t) => {
    localStorage.setItem("lorsain-theme", t);
    document.documentElement.setAttribute("data-theme", t);
  }, theme);

  for (const [name, route] of [
    ["01-home", "/"],
    ["02-news", "/news"],
    ["03-directory", "/politicians"],
    ["04-president", "/politicians/mara-velic-npc001"],
    ["05-cabinet", "/executive/cabinet"],
    ["06-ministry-finance", "/executive/ministry/finance"],
    ["07-ministry-labour", "/executive/ministry/labour"],
    ["08-ministry-economy", "/executive/ministry/economy"],
    ["09-assembly", "/assembly"],
    ["10-statistics", "/statistics"],
    ["11-party-lab", "/parties/PARTY_LAB"],
  ]) {
    await gotoStyled(page, `${BASE}${route}`);
    await shot(page, deskDir, name, { route, theme, viewport: "1440x1000", account: "public" });
  }

  await login(page, "p10-a-p10auth@example.local");
  await gotoStyled(page, `${BASE}/agenda`);
  const skip = page.getByRole("button", { name: /Skip/i });
  if (await skip.count()) await skip.first().click().catch(() => {});
  await shot(page, deskDir, "12-agenda-unelected", {
    route: "/agenda",
    theme,
    viewport: "1440x1000",
    account: "unelected-A",
  });
  await shot(page, dirs.auth, `agenda-A-${theme}`, {
    route: "/agenda",
    theme,
    viewport: "1440x1000",
    account: "unelected-A",
  });
  if (theme === "light") {
    await shot(page, dirs.returnB, "agenda-before", {
      route: "/agenda",
      theme,
      viewport: "1440x1000",
      account: "unelected-A",
      note: "baseline before further advance in this pack",
    });
  }

  await desk.close();

  const mob = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const m = await mob.newPage();
  await m.addInitScript((t) => {
    localStorage.setItem("lorsain-theme", t);
    document.documentElement.setAttribute("data-theme", t);
  }, theme);
  await gotoStyled(m, `${BASE}/news`, { desktop: false });
  await shot(m, mobDir, "01-news", { route: "/news", theme, viewport: "390x844", account: "public" });
  await login(m, "p10-a-p10auth@example.local");
  await gotoStyled(m, `${BASE}/agenda`, { desktop: false });
  await shot(m, mobDir, "02-agenda", { route: "/agenda", theme, viewport: "390x844", account: "unelected-A" });
  await mob.close();
}

await captureTheme("light", dirs.deskL, dirs.mobL);
await captureTheme("dark", dirs.deskD, dirs.mobD);

// Role spot checks (light desktop)
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const p = await ctx.newPage();
await p.addInitScript(() => {
  localStorage.setItem("lorsain-theme", "light");
  document.documentElement.setAttribute("data-theme", "light");
});
for (const [tag, email] of [
  ["B-member", "p10-b-p10auth@example.local"],
  ["C-candidate", "p10-c-p10auth@example.local"],
  ["D-legislator", "p10-d-p10auth@example.local"],
  ["E-minister", "p10-e-p10auth@example.local"],
]) {
  await login(p, email);
  await gotoStyled(p, `${BASE}/agenda`);
  await shot(p, dirs.auth, `agenda-${tag}`, {
    route: "/agenda",
    theme: "light",
    viewport: "1440x1000",
    account: tag,
  });
}
await ctx.close();
await browser.close();

fs.writeFileSync(path.join(ROOT, "manifest.json"), JSON.stringify({ revision: REV, shots: manifest }, null, 2));
fs.writeFileSync(
  path.join(ROOT, "environment.md"),
  `# Final production capture\n\n- Git revision: \`${REV}\`\n- Build mode: production (\`next start\`)\n- Database: \`lorsain_phase10\`\n- Base: ${BASE}\n- Portraits: Notionists atlas via \`.data/portraits-phase10\`\n`,
);
console.log("done", manifest.length, REV);
