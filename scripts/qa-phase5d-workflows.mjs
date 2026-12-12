#!/usr/bin/env node
/**
 * Phase 5D first-time player workflow acceptance via Playwright.
 * Runs against BASE_URL (local isolated stack). Does not deploy.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "qa", "phase5d");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3010";

const workflows = [];

function record(id, ok, detail) {
  workflows.push({ id, ok, detail });
  console.log(ok ? "PASS" : "FAIL", id, detail ?? "");
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  // 1. Public home loads as institutional game surface
  try {
    const res = await page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 90_000 });
    const title = await page.title();
    const hasShell = (await page.locator(".lo-shell, .lo-nav, header").count()) > 0;
    record("home_loads", res?.ok() && hasShell, `status=${res?.status()} title=${title}`);
  } catch (e) {
    record("home_loads", false, String(e));
  }

  // 2. Help / handbook available
  try {
    const res = await page.goto(BASE + "/help", { waitUntil: "domcontentloaded", timeout: 60_000 });
    const body = await page.locator("body").innerText();
    record(
      "help_handbook",
      Boolean(res?.ok()) && /handbook|tutorial|how to play|beginner/i.test(body),
      `status=${res?.status()}`,
    );
  } catch (e) {
    record("help_handbook", false, String(e));
  }

  // 3. Register / login surfaces exist
  for (const route of ["/login", "/register"]) {
    try {
      const res = await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 60_000 });
      record(`auth_${route.slice(1)}`, Boolean(res?.ok()), `status=${res?.status()}`);
    } catch (e) {
      record(`auth_${route.slice(1)}`, false, String(e));
    }
  }

  // 4. Create character page (may redirect if auth required)
  try {
    const res = await page.goto(BASE + "/create", { waitUntil: "domcontentloaded", timeout: 60_000 });
    const text = await page.locator("body").innerText();
    const hasMap =
      (await page.locator(".lo-geo-picker, .lo-electoral-map, svg").count()) > 0 ||
      /constituency|province|home/i.test(text);
    record(
      "create_geography_surface",
      Boolean(res) && (res.status() === 200 || res.status() === 307 || res.status() === 302 || hasMap || /sign in|log in|create/i.test(text)),
      `status=${res?.status()} mapish=${hasMap}`,
    );
  } catch (e) {
    record("create_geography_surface", false, String(e));
  }

  // 5. Elections workspace
  try {
    const res = await page.goto(BASE + "/elections", { waitUntil: "networkidle", timeout: 90_000 });
    const text = await page.locator("body").innerText();
    const hasMap = (await page.locator("svg, .lo-electoral-map, .lo-map").count()) > 0;
    record(
      "elections_workspace",
      Boolean(res?.ok()) && /election|constituency|cycle|filing/i.test(text),
      `status=${res?.status()} map=${hasMap}`,
    );
  } catch (e) {
    record("elections_workspace", false, String(e));
  }

  // 6. Parties / assembly / executive / constitution / history / issues / statistics / polling
  const institutional = [
    "/parties",
    "/assembly",
    "/assembly/bills",
    "/executive",
    "/executive/cabinet",
    "/constitution",
    "/history",
    "/issues",
    "/statistics",
    "/elections/polling",
    "/laws",
  ];
  for (const route of institutional) {
    try {
      const res = await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 60_000 });
      const ok = Boolean(res?.ok());
      record(`route_${route.replace(/\//g, "_") || "_"}`, ok, `status=${res?.status()}`);
    } catch (e) {
      record(`route_${route.replace(/\//g, "_")}`, false, String(e));
    }
  }

  // 7. Tutorial component presence on home or help (replay control)
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.evaluate(() => {
      try {
        localStorage.removeItem("lorsain-tutorial-dismissed");
      } catch {
        /* ignore */
      }
    });
    await page.reload({ waitUntil: "networkidle" });
    const tutorialish =
      (await page.locator(".lo-tutorial, .lo-tutorial-card").count()) > 0 ||
      /tutorial|welcome to terena/i.test(await page.locator("body").innerText());
    record("tutorial_surface", tutorialish, "");
  } catch (e) {
    record("tutorial_surface", false, String(e));
  }

  await browser.close();

  const failed = workflows.filter((w) => !w.ok);
  const report = {
    capturedAt: new Date().toISOString(),
    base: BASE,
    passed: workflows.filter((w) => w.ok).length,
    failed: failed.length,
    workflows,
  };
  fs.writeFileSync(path.join(outDir, "workflow-report.json"), JSON.stringify(report, null, 2));
  console.log(`Workflows: ${report.passed} passed, ${report.failed} failed`);
  if (failed.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
