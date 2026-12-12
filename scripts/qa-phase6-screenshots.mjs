#!/usr/bin/env node
/**
 * Phase 6 dual-theme screenshots (desktop + mobile).
 * Optional auth: PHASE6_EMAIL / PHASE6_PASSWORD.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "qa", "phase6", "screenshots");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3010";
const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase5d";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "mobile-390", width: 390, height: 844 },
];
const THEMES = ["light", "dark"];

fs.mkdirSync(outDir, { recursive: true });

async function login(page, email, password) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 90_000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1000);
  return !page.url().includes("/login");
}

async function discoverRoutes() {
  const routes = [
    { slug: "home", path: "/" },
    { slug: "login", path: "/login" },
    { slug: "register", path: "/register" },
    { slug: "elections", path: "/elections" },
    { slug: "polling", path: "/elections/polling" },
    { slug: "parties", path: "/parties" },
    { slug: "assembly", path: "/assembly" },
    { slug: "executive", path: "/executive" },
    { slug: "cabinet", path: "/executive/cabinet" },
    { slug: "issues", path: "/issues" },
    { slug: "statistics", path: "/statistics" },
    { slug: "history", path: "/history" },
    { slug: "constitution", path: "/constitution" },
    { slug: "help", path: "/help" },
    { slug: "credits-imagery", path: "/credits/imagery" },
  ];
  const notes = [];
  const sql = postgres(DATABASE_URL, { max: 1 });
  try {
    const party = await sql`select canon_id from parties where dissolved_at is null order by assembly_seats desc limit 1`;
    if (party[0]?.canon_id) routes.push({ slug: "party-detail", path: `/parties/${party[0].canon_id}` });
    const pol = await sql`select slug from politicians order by full_name limit 1`;
    if (pol[0]?.slug) routes.push({ slug: "politician-profile", path: `/politicians/${pol[0].slug}` });
    const election = await sql`select id from elections order by scheduled_at desc limit 1`;
    if (election[0]?.id) routes.push({ slug: "campaign", path: `/campaign/${election[0].id}` });
  } catch (e) {
    notes.push(`route discovery: ${String(e)}`);
  } finally {
    await sql.end().catch(() => undefined);
  }
  return { routes, notes };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const report = {
    capturedAt: new Date().toISOString(),
    base: BASE,
    screenshots: [],
    failures: [],
    notes: [],
  };
  const { routes: publicRoutes, notes } = await discoverRoutes();
  report.notes.push(...notes);

  const email = process.env.PHASE6_EMAIL;
  const password = process.env.PHASE6_PASSWORD;
  const authRoutes =
    email && password
      ? [
          { slug: "agenda", path: "/agenda" },
          { slug: "create", path: "/create" },
          { slug: "messages", path: "/messages" },
          { slug: "issues-auth", path: "/issues" },
        ]
      : [];
  if (!authRoutes.length) report.notes.push("No PHASE6_EMAIL/PASSWORD — authenticated screenshots skipped");

  for (const theme of THEMES) {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      });
      await context.addInitScript((t) => {
        try {
          localStorage.setItem("lorsain-theme", t);
        } catch {
          /* ignore */
        }
      }, theme);
      const page = await context.newPage();

      for (const route of publicRoutes) {
        const file = `${theme}__${vp.name}__${route.slug}.png`;
        try {
          await page.goto(`${BASE}${route.path}`, { waitUntil: "networkidle", timeout: 90_000 });
          await page.waitForTimeout(300);
          await page.screenshot({ path: path.join(outDir, file), fullPage: true });
          report.screenshots.push({ theme, viewport: vp.name, route: route.path, file });
          console.log("ok", file);
        } catch (err) {
          report.failures.push({ file, error: String(err) });
          console.error("fail", file, err);
        }
      }

      if (authRoutes.length) {
        const okLogin = await login(page, email, password);
        if (!okLogin) {
          report.failures.push({ file: `${theme}__${vp.name}__auth`, error: "login failed" });
        } else {
          for (const route of authRoutes) {
            const file = `${theme}__${vp.name}__${route.slug}.png`;
            try {
              await page.goto(`${BASE}${route.path}`, { waitUntil: "networkidle", timeout: 90_000 });
              await page.waitForTimeout(300);
              await page.screenshot({ path: path.join(outDir, file), fullPage: true });
              report.screenshots.push({
                theme,
                viewport: vp.name,
                route: route.path,
                file,
                auth: true,
              });
              console.log("ok", file);
            } catch (err) {
              report.failures.push({ file, error: String(err) });
              console.error("fail", file, err);
            }
          }
        }
      }

      await context.close();
    }
  }

  await browser.close();
  fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
  console.log(`Wrote ${report.screenshots.length}; failures ${report.failures.length}`);
  if (report.failures.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
