#!/usr/bin/env node
/**
 * Phase 7.1 visual captures — key institutional / player routes.
 * Reuses Phase 6.2 Playwright + auth patterns. Isolated QA DB only.
 *
 * Captures into docs/qa/phase71/screenshots/
 * If Playwright/browser tooling is unavailable, writes a stub skip register.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "qa", "phase71", "screenshots");
const registerPath = path.join(root, "docs", "qa", "phase71", "SCREENSHOT_REGISTER.md");
const reportPath = path.join(root, "docs", "qa", "phase71", "screenshot-report.json");

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3011";
const DATABASE_URL =
  process.env.QA_DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase62";
const STAMP = process.env.QA_STAMP ?? "phase62_fixed";
const PASS = process.env.QA_PASSWORD ?? "QaPhase62-pass-32chars!!";
const emailA = `qa61_a_${STAMP}@example.test`;

function assertLocal(url, label) {
  const u = new URL(url);
  if (!["127.0.0.1", "localhost", "::1"].includes(u.hostname)) {
    throw new Error(`Refusing non-local ${label} host ${u.hostname}`);
  }
}

assertLocal(DATABASE_URL, "DATABASE_URL");
assertLocal(BASE, "BASE_URL");

fs.mkdirSync(outDir, { recursive: true });

function writeStub(reason, routes) {
  const register = [
    "# Phase 7.1 Screenshot Register",
    "",
    `Fixture stamp: \`${STAMP}\`. Base: \`${BASE}\`.`,
    "",
    `**Status:** skipped — ${reason}`,
    "",
    "| Route | Theme | Viewport | Path | Status | Reason |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  const captures = [];
  for (const route of routes) {
    register.push(
      `| ${route.path} | — | — | — | **skipped** | ${reason.replace(/\|/g, "/")} |`,
    );
    captures.push({
      slug: route.slug,
      path: route.path,
      status: "skipped",
      reason,
    });
  }
  fs.writeFileSync(registerPath, register.join("\n") + "\n");
  const report = {
    capturedAt: new Date().toISOString(),
    base: BASE,
    stamp: STAMP,
    status: "skipped",
    reason,
    captures,
  };
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  console.log("STUB", reason);
  console.log("Wrote", registerPath);
  console.log("Wrote", reportPath);
}

async function resolveRoutes() {
  const routes = [
    { slug: "agenda", path: "/agenda", auth: true },
    { slug: "assembly", path: "/assembly", auth: true },
    { slug: "cabinet", path: "/executive/cabinet", auth: true },
    { slug: "elections", path: "/elections", auth: true },
    { slug: "campaign", path: "/elections", auth: true }, // replaced if election+window exists
    { slug: "statistics", path: "/statistics", auth: true },
    { slug: "settings", path: "/settings", auth: true },
    { slug: "politician-profile", path: `/politicians/p61-ava-${STAMP}`, auth: true },
  ];

  try {
    const sql = postgres(DATABASE_URL, { max: 1, connect_timeout: 5 });
    const election = (
      await sql`
        select e.id
        from elections e
        inner join election_windows w on w.election_id = e.id
        order by e.scheduled_at desc nulls last
        limit 1
      `
    )[0];
    await sql.end({ timeout: 5 });
    if (election?.id) {
      const camp = routes.find((r) => r.slug === "campaign");
      if (camp) camp.path = `/campaign/${election.id}`;
    }
  } catch (e) {
    console.warn("QA DB lookup skipped for campaign route:", String(e).slice(0, 120));
  }
  return routes;
}

async function login(page, email = emailA) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 90_000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1500);
  return !page.url().includes("/login");
}

async function main() {
  const routes = await resolveRoutes();

  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch (e) {
    writeStub(`playwright import failed: ${String(e).slice(0, 120)}`, routes);
    return;
  }

  const viewports = [
    { name: "desktop-1440", width: 1440, height: 900 },
    { name: "mobile-390", width: 390, height: 844 },
  ];
  const themes = ["light", "dark"];
  const register = [
    "# Phase 7.1 Screenshot Register",
    "",
    `Fixture stamp: \`${STAMP}\`. Base: \`${BASE}\`.`,
    "",
    "| Route | Theme | Viewport | Fixture | Path | Status | Defects |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  ];
  const captures = [];

  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch (e) {
    writeStub(`browser launch failed: ${String(e).slice(0, 160)}`, routes);
    return;
  }

  try {
    for (const theme of themes) {
      for (const vp of viewports) {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
        });
        const page = await context.newPage();
        try {
          await page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 90_000 });
        } catch (e) {
          await context.close();
          writeStub(`BASE_URL unreachable (${BASE}): ${String(e).slice(0, 100)}`, routes);
          await browser.close().catch(() => null);
          return;
        }
        await page.evaluate((t) => localStorage.setItem("lorsain-theme", t), theme);
        await page.reload({ waitUntil: "networkidle" });
        const logged = await login(page);
        if (!logged) {
          console.error("login failed", emailA);
          for (const route of routes) {
            const file = `${theme}__${vp.name}__${route.slug}.png`;
            register.push(
              `| ${route.path} | ${theme} | ${vp.name} | ${STAMP} | ${file} | **invalid** (login) | auth failure |`,
            );
            captures.push({
              slug: route.slug,
              path: route.path,
              theme,
              viewport: vp.name,
              file,
              status: "invalid",
              reason: "login failed",
            });
          }
          await context.close();
          continue;
        }
        await page.evaluate(() => localStorage.setItem("lorsain-tutorial-dismissed", "1"));

        for (const route of routes) {
          const file = `${theme}__${vp.name}__${route.slug}.png`;
          const full = path.join(outDir, file);
          try {
            await page.goto(BASE + route.path, { waitUntil: "networkidle", timeout: 90_000 });
            await page.waitForTimeout(600);
            const url = page.url();
            const redirectedLogin = url.includes("/login");
            const bodyText = (await page.locator("body").innerText().catch(() => "")) ?? "";
            const errored = /application error|something went wrong/i.test(bodyText);
            const notFound = /page not found/i.test(bodyText);

            if (route.auth && redirectedLogin) {
              register.push(
                `| ${route.path} | ${theme} | ${vp.name} | ${STAMP} | ${file} | **invalid** (login redirect) | auth failure |`,
              );
              captures.push({
                slug: route.slug,
                path: route.path,
                theme,
                viewport: vp.name,
                file,
                status: "invalid",
                reason: "login redirect",
              });
              console.log("SKIP redirect", file);
              continue;
            }
            if (errored || notFound) {
              register.push(
                `| ${route.path} | ${theme} | ${vp.name} | ${STAMP} | ${file} | **invalid** (${notFound ? "404" : "error"}) | ${notFound ? "missing route/fixture" : "runtime error"} |`,
              );
              captures.push({
                slug: route.slug,
                path: route.path,
                theme,
                viewport: vp.name,
                file,
                status: "invalid",
                reason: notFound ? "404" : "error",
              });
              console.log("SKIP", notFound ? "404" : "error", file);
              continue;
            }

            await page.screenshot({ path: full, fullPage: true });
            const defects = [];
            const overflow = await page.evaluate(
              () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
            );
            if (overflow) defects.push("horizontal overflow");
            const status = defects.length ? "reviewed-defects" : "reviewed-ok";
            register.push(
              `| ${route.path} | ${theme} | ${vp.name} | ${STAMP} | \`${file}\` | ${status} | ${defects.join("; ") || "—"} |`,
            );
            captures.push({
              slug: route.slug,
              path: route.path,
              theme,
              viewport: vp.name,
              file,
              status,
              defects,
            });
            console.log("OK", file, defects.join(";") || "clean");
          } catch (e) {
            register.push(
              `| ${route.path} | ${theme} | ${vp.name} | ${STAMP} | ${file} | **blocked** | ${String(e).slice(0, 80)} |`,
            );
            captures.push({
              slug: route.slug,
              path: route.path,
              theme,
              viewport: vp.name,
              file,
              status: "blocked",
              reason: String(e).slice(0, 160),
            });
            console.log("FAIL", file, e);
          }
        }
        await context.close();
      }
    }
  } finally {
    await browser.close().catch(() => null);
  }

  fs.writeFileSync(registerPath, register.join("\n") + "\n");
  const report = {
    capturedAt: new Date().toISOString(),
    base: BASE,
    stamp: STAMP,
    status: "completed",
    captured: captures.filter((c) => c.status === "reviewed-ok" || c.status === "reviewed-defects")
      .length,
    total: captures.length,
    captures,
  };
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  console.log("Wrote", registerPath);
  console.log("Wrote", reportPath);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
