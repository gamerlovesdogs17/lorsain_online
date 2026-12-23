import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import mongodb from "mongodb";
import { chromium } from "playwright";

const { MongoClient } = mongodb;
const args = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith("--"))
    .map((arg) => {
      const index = arg.indexOf("=");
      return index === -1 ? [arg.slice(2), "true"] : [arg.slice(2, index), arg.slice(index + 1)];
    })
);
const base = String(args.base ?? "http://127.0.0.1:3022");
const database = String(
  args.database ?? "lorsain-2-dev-terena-processing-internal-alpha-browser-s7"
);
if (database !== "lorsain-2-dev-terena-processing-internal-alpha-browser-s7") {
  throw new Error(`Refusing unqualified database: ${database}`);
}
const reportPath =
  String(args.report ?? "") || `docs/rebase/evidence/terena-stage7-visual-review-${database}.json`;
const shotsDir = String(args.shots ?? "docs/rebase/evidence/stage7-screenshots");
mkdirSync(shotsDir, { recursive: true });
const playerPassword = "Stage7Browser!2026";

const client = new MongoClient("mongodb://127.0.0.1:27018/?directConnection=true&replicaSet=rs0");
await client.connect();
const db = client.db(database);
await db
  .collection("users")
  .updateOne(
    { username: "amara_s55" },
    { $set: { password: await bcrypt.hash(playerPassword, 12), updatedAt: new Date() } }
  );
const amara = await db.collection("characters").findOne({ name: "Amara Voss" });
if (!amara) throw new Error("Amara Voss is missing from the browser clone");
const publicHref = `/character/${amara.sequentialId ?? amara._id.toString()}`;

const pages = [
  { slug: "assembly", path: "/assembly" },
  { slug: "government", path: "/government" },
  { slug: "court", path: "/court" },
  { slug: "constitution", path: "/constitution" },
  { slug: "parties", path: "/parties" },
  { slug: "politicians", path: "/politicians" },
  { slug: "actions", path: "/actions" },
  { slug: "budget", path: "/budget" },
  { slug: "banking", path: "/banking" },
  { slug: "economy", path: "/economy" },
  { slug: "corporations", path: "/corporations" },
  { slug: "unions", path: "/unions" },
  { slug: "civil-society", path: "/civil-society" },
  { slug: "history", path: "/history" },
  { slug: "elections", path: "/elections" },
  { slug: "provinces", path: "/provinces" },
  { slug: "province-fdv", path: "/provinces/FDV" },
  { slug: "profile", path: "/profile" },
  { slug: "settings-profile", path: "/settings?section=profile" },
  { slug: "public-profile", path: publicHref },
  { slug: "dashboard", path: "/dashboard" },
  { slug: "atlas", path: "/atlas" },
];
const lightPages = new Set([
  "provinces",
  "province-fdv",
  "assembly",
  "court",
  "budget",
  "civil-society",
  "history",
  "profile",
  "settings-profile",
]);

const browser = await chromium.launch({
  headless: true,
  channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge",
});
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const report = {
  database,
  baseUrl: base,
  startedAt: new Date().toISOString(),
  checks: [],
  pages: [],
  mobilePages: [],
  consoleErrors: [],
  failedRequests: [],
  abortedRequests: [],
  screenshots: [],
};
page.on("console", (message) => {
  if (message.type() === "error") report.consoleErrors.push(message.text());
});
page.on("requestfailed", (request) => {
  const error = request.failure()?.errorText ?? null;
  if (error === "net::ERR_ABORTED") report.abortedRequests.push(request.url());
  else report.failedRequests.push({ url: request.url(), error });
});
page.on("dialog", (dialog) => dialog.dismiss());

async function gotoStable(url) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(300);
}

try {
  await gotoStable(`${base}/login`);
  await page.locator("#login-email").fill("amara_s55");
  await page.locator("#login-password").fill(playerPassword);
  const loginResponse = page.waitForResponse(
    (response) => response.url().endsWith("/api/auth/login"),
    { timeout: 60000 }
  );
  await page.locator('button[type="submit"]').click();
  await loginResponse;
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30000 });

  for (const entry of pages) {
    await page.evaluate(() => window.localStorage.setItem("ahd-theme", "default"));
    await gotoStable(`${base}${entry.path}`);
    await page.waitForTimeout(400);
    const darkFile = path.join(shotsDir, `review-${entry.slug}-dark.png`);
    const h1 = (
      await page
        .locator("h1")
        .first()
        .innerText()
        .catch(() => "")
    )
      .replace(/\s+/g, " ")
      .trim();
    const bodyText = (await page.locator("body").innerText()).replace(/\s+/g, " ").trim();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    await page.screenshot({ path: darkFile, fullPage: false });
    report.screenshots.push(darkFile);
    const row = {
      slug: entry.slug,
      path: entry.path,
      finalPath: new URL(page.url()).pathname + new URL(page.url()).search,
      h1,
      bodyLength: bodyText.length,
      overflow,
      darkScreenshot: darkFile,
      lightScreenshot: null,
    };
    if (lightPages.has(entry.slug)) {
      await page.evaluate(() => window.localStorage.setItem("ahd-theme", "light"));
      await gotoStable(`${base}${entry.path}`);
      await page.waitForTimeout(400);
      const lightFile = path.join(shotsDir, `review-${entry.slug}-light.png`);
      await page.screenshot({ path: lightFile, fullPage: false });
      report.screenshots.push(lightFile);
      row.lightScreenshot = lightFile;
      row.lightOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
    }
    report.pages.push(row);
    console.log(
      `[visual-review] ${entry.slug} -> ${row.finalPath} h1="${row.h1}" length=${bodyText.length} overflow=${overflow}${row.lightOverflow != null ? ` lightOverflow=${row.lightOverflow}` : ""}`
    );
  }

  // Mobile light-theme subset across the main Stage 7 destinations.
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileSlugs = new Set([
    "provinces",
    "assembly",
    "history",
    "profile",
    "settings-profile",
    "civil-society",
  ]);
  for (const entry of pages.filter((item) => mobileSlugs.has(item.slug))) {
    await page.evaluate(() => window.localStorage.setItem("ahd-theme", "light"));
    await gotoStable(`${base}${entry.path}`);
    await page.waitForTimeout(400);
    const file = path.join(shotsDir, `review-${entry.slug}-mobile-light.png`);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    const h1 = (
      await page
        .locator("h1")
        .first()
        .innerText()
        .catch(() => "")
    )
      .replace(/\s+/g, " ")
      .trim();
    await page.screenshot({ path: file, fullPage: false });
    report.screenshots.push(file);
    report.mobilePages.push({ slug: entry.slug, path: entry.path, h1, overflow, screenshot: file });
    console.log(`[visual-review] mobile ${entry.slug} overflow=${overflow} h1="${h1}"`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });

  const badOverflow = report.pages.filter(
    (row) => row.overflow > 1 || (row.lightOverflow != null && row.lightOverflow > 1)
  );
  report.checks.push({
    name: "review pages rendered without horizontal overflow on desktop dark and light themes",
    passed: badOverflow.length === 0,
    detail: badOverflow,
  });
  report.checks.push({
    name: "review pages rendered visible headings",
    passed: report.pages.every((row) => row.h1.length > 0),
    detail: report.pages.filter((row) => !row.h1).map((row) => row.slug),
  });
  const badMobile = report.mobilePages.filter((row) => row.overflow > 1 || !row.h1);
  report.checks.push({
    name: "mobile Stage 7 pages rendered without horizontal overflow in light theme",
    passed: badMobile.length === 0,
    detail: badMobile,
  });
  report.checks.push({
    name: "no console errors during visual review",
    passed: report.consoleErrors.length === 0,
    detail: report.consoleErrors,
  });
  report.checks.push({
    name: "no failed network requests during visual review",
    passed: report.failedRequests.length === 0,
    detail: report.failedRequests,
  });
  report.ok = report.checks.every((row) => row.passed);
  report.finishedAt = new Date().toISOString();
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(
    JSON.stringify({
      ok: report.ok,
      report: reportPath,
      pages: report.pages.length,
      screenshots: report.screenshots.length,
      checks: report.checks.length,
      consoleErrors: report.consoleErrors.length,
      failedRequests: report.failedRequests.length,
    })
  );
  if (!report.ok) process.exitCode = 1;
} catch (error) {
  report.ok = false;
  report.error = error instanceof Error ? error.message : String(error);
  report.finishedAt = new Date().toISOString();
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.error(report.error);
  process.exitCode = 1;
} finally {
  await browser.close();
  await client.close();
}
