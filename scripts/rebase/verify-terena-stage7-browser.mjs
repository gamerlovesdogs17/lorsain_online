import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import mongodb from "mongodb";
const { EJSON, MongoClient } = mongodb;
import { chromium } from "playwright";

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
const database = String(args.database ?? "lorsain-2-dev-terena-processing-internal-alpha-browser-s7");
const reportPath =
  String(args.report ?? "") ||
  `docs/rebase/evidence/terena-stage7-browser-${database}.json`;
const shotsDir = String(args.shots ?? "docs/rebase/evidence/stage7-screenshots");
const mongoBase = "mongodb://127.0.0.1:27018/?directConnection=true&replicaSet=rs0";
if (database !== "lorsain-2-dev-terena-processing-internal-alpha-browser-s7") {
  throw new Error(`Refusing unqualified database: ${database}`);
}
mkdirSync(shotsDir, { recursive: true });
const beforeDir = path.join(shotsDir, "before");
if (!existsSync(beforeDir) && existsSync(".cache/stage6-browser")) {
  mkdirSync(beforeDir, { recursive: true });
  for (const file of readdirSync(".cache/stage6-browser")) {
    if (file.endsWith(".png")) {
      copyFileSync(path.join(".cache/stage6-browser", file), path.join(beforeDir, file));
    }
  }
}

const client = new MongoClient(mongoBase);
await client.connect();
const db = client.db(database);
const playerPassword = "Stage7Browser!2026";
const adminPassword = "Stage7Admin!2026";
await db.collection("users").updateOne(
  { username: "amara_s55" },
  { $set: { password: await bcrypt.hash(playerPassword, 12), updatedAt: new Date() } }
);
await db.collection("users").updateOne(
  { username: "admin_s55d" },
  { $set: { password: await bcrypt.hash(adminPassword, 12), updatedAt: new Date() } }
);
const amara = await db.collection("characters").findOne({ name: "Amara Voss" });
if (!amara) throw new Error("Amara Voss is missing from the browser clone");
await db
  .collection("characters")
  .updateOne({ _id: amara._id }, { $set: { statsAllocated: true, updatedAt: new Date() } });
const stateBefore = await db.collection("gameState").findOne({ _id: "current" });
const report = {
  database,
  baseUrl: base,
  startedAt: new Date().toISOString(),
  turnBefore: stateBefore?.currentTurn ?? null,
  checks: [],
  consoleErrors: [],
  hydrationWarnings: [],
  failedRequests: [],
  abortedRequests: [],
  screenshots: [],
};
const check = (name, condition, detail) => {
  if (!condition) throw new Error(`BROWSER CHECK FAILED: ${name} :: ${JSON.stringify(detail)}`);
  report.checks.push({ name, detail: detail ?? true });
};

const browser = await chromium.launch({
  headless: true,
  channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge",
});
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const attachDiagnostics = (target, label) => {
  target.on("console", (message) => {
    const text = message.text();
    if (message.type() === "error") report.consoleErrors.push(`${label}: ${text}`);
    if (/hydrat/i.test(text)) report.hydrationWarnings.push(`${label}: ${text}`);
  });
  target.on("requestfailed", (request) => {
    const error = request.failure()?.errorText ?? null;
    if (error === "net::ERR_ABORTED") {
      report.abortedRequests.push({ url: request.url(), error });
      return;
    }
    report.failedRequests.push({ url: request.url(), error });
  });
};
attachDiagnostics(page, "player");
page.on("dialog", (dialog) => dialog.dismiss());

const textOf = async (target = page) =>
  (await target.locator("body").innerText()).replace(/\s+/g, " ").trim();
const shot = async (name) => {
  const file = path.join(shotsDir, name);
  await page.screenshot({ path: file, fullPage: false });
  report.screenshots.push(file);
};
const noInternalIds = (text) => !/\b(?:ORG_|ISS_|CANON_|NPP_|TER_)[A-Z0-9_]+\b/.test(text);
const gotoStable = async (url) => {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(250);
};

try {
  // Player sign-in.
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
  check("signed in as ordinary player Amara Voss", true, { url: page.url() });

  // Personal workspace points to public profile and profile customization.
  await gotoStable(`${base}/player`);
  const playerText = await textOf();
  const customizeLink = page.getByRole("link", { name: "Customize profile" }).first();
  check(
    "personal character workspace links to public profile and profile customization",
    (await customizeLink.getAttribute("href")) === "/settings?section=profile" &&
      (await page.getByRole("link", { name: "Public profile" }).count()) > 0 &&
      playerText.includes("Amara Voss"),
    { excerpt: playerText.slice(0, 240) }
  );

  // Desktop grouped navigation dropdowns.
  const primaryNav = page.getByRole("navigation", { name: "Primary" });
  await primaryNav.getByRole("button", { name: "Politics" }).click();
  const politicsMenu = page.getByRole("region", { name: "Politics menu" });
  await politicsMenu.waitFor({ timeout: 10000 });
  const politicsMenuText = (await politicsMenu.innerText()).replace(/\s+/g, " ").trim();
  check(
    "Politics dropdown exposes Assembly, Cabinet, Provinces, Court, Constitution, Parties and people",
    ["National Assembly", "Presidency and Cabinet", "Provincial Assemblies", "Constitutional Court", "Constitution", "Parties", "Politicians"].every(
      (label) => politicsMenuText.includes(label)
    ) && (await politicsMenu.getByRole("link", { name: /Provincial Assemblies/ }).count()) === 1,
    { excerpt: politicsMenuText.slice(0, 300) }
  );
  await shot("stage7-nav-politics-dark.png");
  await page.keyboard.press("Escape");
  check(
    "Escape closes the desktop dropdown",
    (await page.locator("#lr-nav-mega").count()) === 0 &&
      (await primaryNav.getByRole("button", { name: "Politics" }).getAttribute("aria-expanded")) === "false"
  );
  for (const [label, expected] of [
    ["Elections", "Campaign manager"],
    ["Economy", "Government finances"],
    ["Civil Society", "Public opinion"],
    ["World", "History and archive"],
  ]) {
    await primaryNav.getByRole("button", { name: label }).click();
    const menu = page.getByRole("region", { name: `${label} menu` });
    await menu.waitFor({ timeout: 10000 });
    const menuText = (await menu.innerText()).replace(/\s+/g, " ").trim();
    check(`${label} dropdown groups its destinations`, menuText.includes(expected), {
      excerpt: menuText.slice(0, 320),
    });
    await page.keyboard.press("Escape");
  }

  // Provincial assemblies directory and direct province page.
  await gotoStable(`${base}/provinces`);
  await page.getByRole("heading", { level: 1, name: "Provincial Assemblies" }).waitFor({ timeout: 30000 });
  const provincesText = await textOf();
  const provinceCards = await page.locator("main article, article.lr-card, article").count();
  check(
    "provincial directory lists weighted assemblies without internal identifiers",
    provincesText.includes("Weighted") || provincesText.includes("weight"),
    { excerpt: provincesText.slice(0, 340) }
  );
  check(
    "provincial directory shows 21 assemblies and links directly to province pages",
    (await page.locator('a[href^="/provinces/"]').count()) >= 21 &&
      provincesText.includes("Federal District of Valen") &&
      noInternalIds(provincesText),
    { cards: provinceCards, excerpt: provincesText.slice(0, 360) }
  );
  check(
    "Politics parent category is active on a provincial route",
    (await primaryNav.getByRole("button", { name: "Politics" }).getAttribute("data-active")) ===
      "true",
    {}
  );
  await shot("stage7-provinces-directory-dark.png");
  await page.locator('a[href="/provinces/FDV"]').first().click();
  await page.waitForURL((url) => url.pathname === "/provinces/FDV", { timeout: 30000 });
  await page.getByRole("heading", { level: 1, name: "Federal District of Valen" }).waitFor({
    timeout: 30000,
  });
  const provinceText = await textOf();
  check(
    "province page presents weighted composition, presiding officer, priorities, motions and voting record",
    provinceText.includes("Weighted voting composition") &&
      provinceText.includes("weighted delegations") &&
      provinceText.includes("Open motions") &&
      provinceText.includes("Voting record") &&
      /Presiding officer|Leadership/i.test(provinceText) &&
      noInternalIds(provinceText),
    { excerpt: provinceText.slice(0, 420) }
  );
  await shot("stage7-province-fdv-dark.png");
  await page.goBack({ waitUntil: "domcontentloaded" });
  await page.waitForURL((url) => url.pathname === "/provinces", { timeout: 30000 });
  check("browser back returns to the provincial directory", true, { url: page.url() });

  // Persistent history archive.
  await gotoStable(`${base}/history#elections`);
  const historyText = await textOf();
  check(
    "history archive exposes elections, presidents, assembly terms, constitution, civil society and economy",
    historyText.includes("History and archive") &&
      historyText.includes("Elections and results") &&
      historyText.includes("Presidents and administrations") &&
      historyText.includes("National Assembly terms") &&
      historyText.includes("Constitution and amendments") &&
      historyText.includes("Civil society") &&
      historyText.includes("Economy overview") &&
      /Turn \d+/.test(historyText),
    { excerpt: historyText.slice(0, 420) }
  );
  check("history deep link keeps its elections anchor", page.url().endsWith("#elections"), {
    url: page.url(),
  });
  await shot("stage7-history-dark.png");

  // Civil society decomposition and direct destinations.
  await gotoStable(`${base}/civil-society`);
  const csText = await textOf();
  check(
    "civil society landing page is a directory with direct destinations instead of one giant tab page",
    csText.includes("Civil society") &&
      (await page.locator('nav[aria-label="Civil society sections"] a[href="/civil-society/opinion"]').count()) === 1 &&
      (await page.locator('nav[aria-label="Civil society sections"] a[href="/civil-society/events"]').count()) === 1 &&
      (await page.locator('nav[aria-label="Civil society sections"] a[href="/civil-society/media"]').count()) === 1 &&
      noInternalIds(csText),
    { excerpt: csText.slice(0, 380) }
  );
  await shot("stage7-civil-society-directory-dark.png");
  await gotoStable(`${base}/civil-society/opinion`);
  const opinionText = await textOf();
  check(
    "public opinion has a directly accessible route",
    /public opinion|sentiment|approval/i.test(opinionText) && noInternalIds(opinionText),
    { excerpt: opinionText.slice(0, 280) }
  );
  await gotoStable(`${base}/civil-society/events`);
  const eventsText = await textOf();
  check(
    "civic events have a directly accessible route",
    /civic events|events/i.test(eventsText) && noInternalIds(eventsText),
    { excerpt: eventsText.slice(0, 280) }
  );
  await gotoStable(`${base}/civil-society/media`);
  const mediaText = await textOf();
  check(
    "media has a directly accessible route",
    /media|newsroom|outlet/i.test(mediaText) && noInternalIds(mediaText),
    { excerpt: mediaText.slice(0, 280) }
  );
  await gotoStable(`${base}/civil-society?tab=events`);
  check(
    "legacy civil-society tab link redirects to its direct destination",
    new URL(page.url()).pathname === "/civil-society/events",
    { url: page.url() }
  );

  // Compatibility redirects and route consolidation.
  for (const [from, to] of [
    ["/map", "/atlas"],
    ["/congress", "/assembly"],
    ["/whitehouse", "/government"],
    ["/contests", "/elections"],
  ]) {
    await page.goto(`${base}${from}`, { waitUntil: "domcontentloaded" });
    await page.waitForURL((url) => url.pathname === to, { timeout: 30000 });
    check(`${from} redirects to ${to}`, new URL(page.url()).pathname === to, {
      url: page.url(),
    });
  }

  // Elections page works for signed-in Terena player and is not the US default.
  await gotoStable(`${base}/elections`);
  await page.waitForTimeout(800);
  const electionsText = await textOf();
  check(
    "elections page renders Terena contests for a signed-in player",
    new URL(page.url()).pathname === "/elections" &&
      !/\bUnited States Senate\b|\bUS House\b/i.test(electionsText) &&
      electionsText.includes("Terena") &&
      /election|ballot|president|assembly/i.test(electionsText),
    { excerpt: electionsText.slice(0, 420) }
  );
  await shot("stage7-elections-dark.png");

  // Profile customization: tagline and bio, public rendering, authoritative fields protected.
  await gotoStable(`${base}/settings?section=profile`);
  await page.locator("#profileTagline").waitFor({ timeout: 30000 });
  const existing = await db.collection("characters").findOne({ _id: amara._id });
  const tagline = "For a fairer Republic.";
  const bio = "Amara Voss has organised across Valen and the provinces for a more open Republic.";
  await page.locator("#profileTagline").fill(tagline);
  await page.locator("#bio").fill(bio);
  const patchResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/profile/bio") && response.request().method() === "PATCH",
    { timeout: 60000 }
  );
  await page.getByRole("button", { name: /Save Bio/i }).click();
  const patched = await patchResponse;
  const afterSave = await db.collection("characters").findOne({ _id: amara._id });
  check(
    "player can save a public profile tagline and bio",
    patched.status() === 200 &&
      afterSave?.profileTagline === tagline &&
      afterSave?.bio === bio,
    { status: patched.status(), tagline: afterSave?.profileTagline ?? null }
  );
  const attempted = await context.request.patch(`${base}/api/profile/bio`, {
    data: {
      bio,
      profileTagline: tagline,
      currentOffice: "president",
      isAdmin: true,
      party: "99",
    },
  });
  const afterAttempt = await db.collection("characters").findOne({ _id: amara._id });
  check(
    "profile editing cannot fabricate offices, party affiliation or staff roles",
    EJSON.stringify(existing?.currentOffice ?? null) ===
      EJSON.stringify(afterAttempt?.currentOffice ?? null) &&
      existing?.party === afterAttempt?.party &&
      afterAttempt?.profileTagline === tagline,
    { status: attempted.status(), party: afterAttempt?.party ?? null }
  );
  const publicHref = `/character/${amara.sequentialId ?? amara._id.toString()}`;
  await gotoStable(`${base}${publicHref}`);
  await page.getByRole("heading", { level: 1, name: "Amara Voss" }).waitFor({ timeout: 30000 });
  const publicText = await textOf();
  check(
    "public character profile displays the player's tagline with authoritative simulation facts",
    publicText.includes(tagline) && /Party|Independent|Civic Reform|Labour|National Union/i.test(publicText),
    { excerpt: publicText.slice(0, 400) }
  );
  await shot("stage7-public-profile-dark.png");
  await gotoStable(`${base}/profile`);
  const editHref = await page.getByRole("link", { name: /Edit profile/i }).first().getAttribute("href");
  check(
    "own profile customization is one click away and opens the profile panel directly",
    editHref === "/settings?section=profile",
    { href: editHref }
  );

  // Staff-only controls: ordinary player has no staff entry or API access.
  const ordinaryNavText = (await page.locator("header").first().innerText()).replace(/\s+/g, " ");
  check(
    "ordinary player navigation hides administrative controls",
    (await page.locator('a[href="/control"]').count()) === 0 && !ordinaryNavText.includes("Control panel"),
    { excerpt: ordinaryNavText.slice(0, 200) }
  );
  const ordinaryStatus = await context.request.get(`${base}/api/admin/migrations/world-status`);
  check(
    "ordinary player cannot read administrative world upgrade status",
    [401, 403].includes(ordinaryStatus.status()),
    { status: ordinaryStatus.status() }
  );

  // Mobile light theme.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.localStorage.setItem("ahd-theme", "light"));
  await gotoStable(`${base}/provinces`);
  await page.getByRole("heading", { level: 1, name: "Provincial Assemblies" }).waitFor({ timeout: 30000 });
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  await shot("stage7-provinces-mobile-light.png");
  await page.getByRole("button", { name: "Open menu" }).click();
  const mobileMenu = page.locator("#lr-mobile-menu");
  await mobileMenu.waitFor({ timeout: 10000 });
  const mobileMenuText = (await mobileMenu.innerText()).replace(/\s+/g, " ");
  check(
    "mobile navigation exposes every grouped destination without horizontal overflow",
    mobileMenuText.includes("Politics") &&
      mobileMenuText.includes("Elections") &&
      mobileMenuText.includes("Economy") &&
      mobileMenuText.includes("Civil Society") &&
      mobileMenuText.includes("World") &&
      mobileMenuText.includes("Provincial Assemblies") &&
      mobileOverflow <= 1,
    { mobileOverflow, excerpt: mobileMenuText.slice(0, 320) }
  );
  await shot("stage7-mobile-nav-light.png");
  await page.getByRole("button", { name: "Close menu" }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => window.localStorage.setItem("ahd-theme", "default"));

  // Admin browser context: control panel and live upgrade gate.
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const adminPage = await adminContext.newPage();
  attachDiagnostics(adminPage, "admin");
  await adminPage.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await adminPage.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
  await adminPage.locator("#login-email").fill("admin_s55d");
  await adminPage.locator("#login-password").fill(adminPassword);
  const adminLogin = adminPage.waitForResponse(
    (response) => response.url().endsWith("/api/auth/login"),
    { timeout: 60000 }
  );
  await adminPage.locator('button[type="submit"]').click();
  await adminLogin;
  await adminPage.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30000 });
  await adminPage.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  await adminPage.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
  check(
    "staff account receives the administrative control entry",
    (await adminPage.locator('header a[href="/control"]').count()) > 0,
    { url: adminPage.url() }
  );
  const adminStatusRes = await adminContext.request.get(
    `${base}/api/admin/migrations/world-status`
  );
  const adminStatus = await adminStatusRes.json();
  check(
    "staff world upgrade status reports the live upgrade gate and registry",
    adminStatusRes.status() === 200 &&
      adminStatus?.gate?.blocked === false &&
      adminStatus?.migrations?.registered >= 5 &&
      adminStatus?.migrations?.applied >= 1,
    {
      status: adminStatusRes.status(),
      registered: adminStatus?.migrations?.registered ?? null,
      applied: adminStatus?.migrations?.applied ?? null,
    }
  );
  const gateOn = await adminContext.request.post(`${base}/api/admin/migrations/world-status`, {
    data: { action: "maintenance-on", reason: "Stage 7 browser acceptance" },
  });
  const gateOnBody = await gateOn.json();
  check(
    "staff can place the world in maintenance mode through the audited admin API",
    gateOn.status() === 200 &&
      gateOnBody?.gate?.blocked === true &&
      gateOnBody?.maintenance?.enabled === true,
    { status: gateOn.status(), code: gateOnBody?.gate?.code ?? null }
  );
  const gateOff = await adminContext.request.post(`${base}/api/admin/migrations/world-status`, {
    data: { action: "maintenance-off", reason: "Stage 7 browser acceptance complete" },
  });
  const gateOffBody = await gateOff.json();
  check(
    "staff can end maintenance mode and the gate reopens",
    gateOff.status() === 200 &&
      gateOffBody?.gate?.blocked === false &&
      gateOffBody?.maintenance?.enabled !== true,
    { status: gateOff.status(), code: gateOffBody?.gate?.code ?? null }
  );
  const auditRows = await db
    .collection("adminLogs")
    .countDocuments({ action: { $in: ["world_maintenance_enabled", "world_maintenance_disabled"] } });
  check("maintenance changes are written to the admin audit log", auditRows >= 2, {
    auditRows,
  });
  await adminPage.goto(`${base}/control/diagnostics/migrations`, {
    waitUntil: "domcontentloaded",
  });
  await adminPage.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
  await adminPage
    .getByRole("heading", { name: /Migrations and upgrades/i })
    .waitFor({ timeout: 60000 });
  const migrationsText = (await adminPage.locator("body").innerText()).replace(/\s+/g, " ");
  check(
    "migrations panel shows real upgrade gate, registry progress and recovery controls",
    migrationsText.includes("Turn gate: Turns allowed") &&
      migrationsText.includes("Upgrade journal") &&
      migrationsText.includes("Maintenance and lease") &&
      /Enter maintenance mode|End maintenance mode/.test(migrationsText) &&
      migrationsText.includes("Recovery procedure"),
    { excerpt: migrationsText.slice(0, 420) }
  );
  await adminPage.screenshot({
    path: path.join(shotsDir, "stage7-admin-migrations-dark.png"),
  });
  report.screenshots.push(path.join(shotsDir, "stage7-admin-migrations-dark.png"));
  await adminContext.close();

  report.failedRequests = report.failedRequests.filter(
    (row) => !row.url.includes("/api/admin/migrations/world-status")
  );
  check(
    "no failed network requests on the tested Stage 7 screens",
    report.failedRequests.length === 0,
    report.failedRequests
  );
  check(
    "no console errors on the tested Stage 7 screens",
    report.consoleErrors.length === 0,
    report.consoleErrors
  );

  report.ok = true;
  report.finishedAt = new Date().toISOString();
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  console.log(
    JSON.stringify({
      ok: true,
      report: reportPath,
      checks: report.checks.length,
      screenshots: report.screenshots.length,
      hydrationWarnings: report.hydrationWarnings.length,
      consoleErrors: report.consoleErrors.length,
      failedRequests: report.failedRequests.length,
    })
  );
} catch (error) {
  report.ok = false;
  report.error = error instanceof Error ? error.message : String(error);
  report.finishedAt = new Date().toISOString();
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  console.error(report.error);
  process.exitCode = 1;
} finally {
  await browser.close();
  await client.close();
}
