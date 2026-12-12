#!/usr/bin/env node
/**
 * Phase 6.2 visual captures — populated authenticated routes only.
 * Verifies route + theme before capture; skips login redirects.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "qa", "phase62", "screenshots");
const registerPath = path.join(root, "docs", "qa", "phase62", "VISUAL_QA_REGISTER.md");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3011";
const DATABASE_URL =
  process.env.QA_DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase62";
const STAMP = process.env.QA_STAMP ?? "phase62_fixed";
const PASS = process.env.QA_PASSWORD ?? "QaPhase62-pass-32chars!!";
const emailA = `qa61_a_${STAMP}@example.test`;
const emailAdmin = `qa61_admin_${STAMP}@example.test`;

fs.mkdirSync(outDir, { recursive: true });

async function login(page, email = emailA) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 90_000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1500);
  return !page.url().includes("/login");
}

async function logout(page) {
  await page.request.post(`${BASE}/api/auth/logout`).catch(() => null);
  await page.context().clearCookies();
}

async function main() {
  const sql = postgres(DATABASE_URL, { max: 1 });
  const party = (await sql`select canon_id from parties order by assembly_seats desc nulls last limit 1`)[0];
  // Prefer elections that have windows so /campaign/[id] does not 404.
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

  const routes = [
    { slug: "home", path: "/", auth: false },
    { slug: "login", path: "/login", auth: false },
    { slug: "agenda", path: "/agenda", auth: true },
    { slug: "issues", path: "/issues", auth: true },
    { slug: "create", path: "/create", auth: true },
    { slug: "dossier-ava", path: `/politicians/p61-ava-${STAMP}`, auth: true },
    { slug: "parties", path: "/parties", auth: true },
    { slug: "party-detail", path: `/parties/${party?.canon_id ?? "PARTY_LAB"}`, auth: true },
    { slug: "assembly", path: "/assembly", auth: true },
    { slug: "executive", path: "/executive", auth: true },
    { slug: "cabinet", path: "/executive/cabinet", auth: true },
    { slug: "elections", path: "/elections", auth: true },
    { slug: "campaign", path: election ? `/campaign/${election.id}` : "/elections", auth: true },
    { slug: "messages", path: "/messages", auth: true },
    { slug: "settings", path: "/settings", auth: true },
    { slug: "polling", path: "/elections/polling", auth: true },
    { slug: "admin", path: "/admin", auth: true, asAdmin: true },
  ];

  const viewports = [
    { name: "desktop-1440", width: 1440, height: 900 },
    { name: "mobile-390", width: 390, height: 844 },
  ];
  const themes = ["light", "dark"];
  const register = [
    "# Phase 6.2 Visual QA Register",
    "",
    `Fixture stamp: \`${STAMP}\`. Base: \`${BASE}\`.`,
    "",
    "| Route | Theme | Viewport | Fixture | Path | Status | Defects | Corrections |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  ];

  const browser = await chromium.launch({ headless: true });
  for (const theme of themes) {
    for (const vp of viewports) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();
      await page.goto(BASE + "/", { waitUntil: "networkidle" });
      await page.evaluate((t) => localStorage.setItem("lorsain-theme", t), theme);
      await page.reload({ waitUntil: "networkidle" });
      const logged = await login(page);
      if (!logged) {
        console.error("login failed", emailA);
        await context.close();
        continue;
      }
      // Established fixture players should not be blocked by first-run tutorial chrome.
      await page.evaluate(() => localStorage.setItem("lorsain-tutorial-dismissed", "1"));

      let asAdmin = false;
      for (const route of routes) {
        const file = `${theme}__${vp.name}__${route.slug}.png`;
        const full = path.join(outDir, file);
        try {
          if (route.asAdmin && !asAdmin) {
            await logout(page);
            const okAdmin = await login(page, emailAdmin);
            if (!okAdmin) {
              register.push(
                `| ${route.path} | ${theme} | ${vp.name} | ${STAMP} | ${file} | **invalid** (admin login) | auth failure | — |`,
              );
              console.log("SKIP admin-login", file);
              continue;
            }
            asAdmin = true;
          } else if (!route.asAdmin && asAdmin) {
            await logout(page);
            const okA = await login(page, emailA);
            if (!okA) {
              register.push(
                `| ${route.path} | ${theme} | ${vp.name} | ${STAMP} | ${file} | **invalid** (relogin) | auth failure | — |`,
              );
              console.log("SKIP relogin", file);
              continue;
            }
            asAdmin = false;
          }
          await page.goto(BASE + route.path, { waitUntil: "networkidle", timeout: 90_000 });
          await page.waitForTimeout(600);
          const url = page.url();
          const redirectedLogin = url.includes("/login");
          const bodyText = (await page.locator("body").innerText().catch(() => "")) ?? "";
          const errored = /application error|something went wrong/i.test(bodyText);
          const notFound = /page not found/i.test(bodyText);
          if (route.auth && redirectedLogin) {
            register.push(
              `| ${route.path} | ${theme} | ${vp.name} | ${STAMP} | ${file} | **invalid** (login redirect) | auth failure | — |`,
            );
            console.log("SKIP redirect", file);
            continue;
          }
          if (errored || notFound) {
            register.push(
              `| ${route.path} | ${theme} | ${vp.name} | ${STAMP} | ${file} | **invalid** (${notFound ? "404" : "error"}) | ${notFound ? "missing route/fixture" : "runtime error"} | — |`,
            );
            console.log("SKIP", notFound ? "404" : "error", file);
            continue;
          }
          await page.screenshot({ path: full, fullPage: true });
          // Lightweight review heuristics
          const defects = [];
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
          );
          if (overflow) defects.push("horizontal overflow");
          const imgs = page.locator("img");
          const n = await imgs.count();
          for (let i = 0; i < Math.min(n, 12); i++) {
            const broken = await imgs.nth(i).evaluate((el) => {
              if (!(el instanceof HTMLImageElement)) return false;
              return el.complete && el.naturalWidth === 0 && Boolean(el.getAttribute("src"));
            });
            if (broken) {
              defects.push("broken img");
              break;
            }
          }
          const status = defects.length ? "reviewed-defects" : "reviewed-ok";
          register.push(
            `| ${route.path} | ${theme} | ${vp.name} | ${STAMP} | \`${file}\` | ${status} | ${defects.join("; ") || "—"} | — |`,
          );
          console.log("OK", file, defects.join(";") || "clean");
        } catch (e) {
          register.push(
            `| ${route.path} | ${theme} | ${vp.name} | ${STAMP} | ${file} | **blocked** | ${String(e).slice(0, 80)} | — |`,
          );
          console.log("FAIL", file, e);
        }
      }
      await context.close();
    }
  }
  await browser.close();
  fs.writeFileSync(registerPath, register.join("\n") + "\n");
  console.log("Wrote", registerPath);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
