import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { MongoClient } from "mongodb";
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
const base = String(args.base ?? "http://127.0.0.1:3021");
const database = String(args.database ?? "");
const reportPath =
  String(args.report ?? "") ||
  `docs/rebase/evidence/terena-stage6-browser-${database || "unknown"}.json`;
const shotsDir = String(args.shots ?? ".cache/stage6-browser");
const mongoBase = "mongodb://127.0.0.1:27018/?directConnection=true&replicaSet=rs0";
if (!/^lorsain-2-dev-terena-processing-internal-alpha-stage6-20261222$/.test(database)) {
  throw new Error(`Refusing unqualified database: ${database}`);
}
mkdirSync(shotsDir, { recursive: true });

const client = new MongoClient(mongoBase);
await client.connect();
const db = client.db(database);
const password = "Stage6Browser!2026";
await db
  .collection("users")
  .updateOne(
    { username: "amara_s55" },
    { $set: { password: await bcrypt.hash(password, 12), updatedAt: new Date() } }
  );
const amara = await db.collection("characters").findOne({ name: "Amara Voss" });
// Resolve the unrelated legacy stat-allocation gate on this isolated clone so
// it does not overlay Stage 6 screens during the browser walkthrough.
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
const attachDiagnostics = (target) => {
  target.on("console", (message) => {
    const text = message.text();
    if (message.type() === "error") report.consoleErrors.push(text);
    if (/hydrat/i.test(text)) report.hydrationWarnings.push(text);
  });
  target.on("requestfailed", (request) => {
    const error = request.failure()?.errorText ?? null;
    // In-flight layout fetches are cancelled normally when the test navigates
    // or reloads; keep them visible in the report without treating them as
    // broken endpoints.
    if (error === "net::ERR_ABORTED") {
      report.abortedRequests.push({ url: request.url(), error });
      return;
    }
    report.failedRequests.push({ url: request.url(), error });
  });
};
attachDiagnostics(page);
page.on("dialog", (dialog) => dialog.dismiss());

const textOf = async (target = page) =>
  (await target.locator("body").innerText()).replace(/\s+/g, " ").trim();
const shot = async (name) => {
  const file = path.join(shotsDir, name);
  await page.screenshot({ path: file, fullPage: false });
  report.screenshots.push(file);
};

try {
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 30000 });
  await page.locator("#login-email").fill("amara_s55");
  await page.locator("#login-password").fill(password);
  const loginResponse = page.waitForResponse(
    (response) => response.url().endsWith("/api/auth/login"),
    { timeout: 20000 }
  );
  await page.locator('button[type="submit"]').click();
  await loginResponse;
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30000 });
  check("signed in as ordinary player Amara Voss", true, { url: page.url() });

  // Civil society directory.
  await page.goto(`${base}/civil-society`, { waitUntil: "domcontentloaded" });
  await page.getByText("Organization directory").waitFor({ timeout: 30000 });
  await page.waitForTimeout(500);
  const directoryText = await textOf();
  check(
    "directory shows canonical Terena organizations with leadership, treasury and capacity",
    /Civil society/i.test(directoryText) &&
      directoryText.includes("Civil Liberties Forum") &&
      directoryText.includes("Terenan Confederation of Labor") &&
      directoryText.includes("Valen Civic Review") &&
      /Organization directory/i.test(directoryText) &&
      /Treasury/i.test(directoryText) &&
      /Organizing capacity/i.test(directoryText),
    { excerpt: directoryText.slice(0, 420) }
  );
  check(
    "directory player copy does not expose internal identifiers",
    !/\b(?:ISS_|ORG_|CANON_)[A-Z0-9_]+/.test(directoryText) &&
      !/civilSociety[A-Z]\w+/.test(directoryText),
    { excerpt: directoryText.slice(0, 200) }
  );
  await shot("stage6-directory-dark.png");

  // Public opinion tab.
  await page.getByRole("tab", { name: "Public opinion" }).click();
  await page.getByText("National sentiment, turn 82").waitFor({ timeout: 15000 });
  const opinionText = await textOf();
  check(
    "public opinion tab renders national, group and regional sentiment",
    opinionText.includes("Institutional trust") &&
      opinionText.includes("Regional sentiment") &&
      opinionText.includes("Population groups") &&
      opinionText.includes("Federal District of Valen") &&
      /Change from previous snapshot/.test(opinionText),
    { excerpt: opinionText.slice(0, 420) }
  );

  // Civic events tab and real RSVP interaction.
  await page.getByRole("tab", { name: "Civic events" }).click();
  await page.getByText("Civic events and mobilization").waitFor({ timeout: 15000 });
  const eventsText = await textOf();
  check(
    "civic events tab lists persisted events with schedules, participation and completed outcomes",
    eventsText.includes("Valen Fair Wages Petition") &&
      eventsText.includes("Completed") &&
      eventsText.includes("Valen Town Hall on Rights and Wages") &&
      eventsText.includes("Turn "),
    { excerpt: eventsText.slice(0, 420) }
  );
  const targetEvent = await db.collection("civilSocietyCivicEvents").findOne({
    countryId: "TER",
    status: { $in: ["planned", "active"] },
    participantCharacterIds: { $ne: amara._id },
  });
  check("an open civic event exists for browser participation", Boolean(targetEvent), {
    eventTitle: targetEvent?.title ?? null,
  });
  const activeParticipate = page
    .locator("article")
    .filter({ hasText: targetEvent.title })
    .getByRole("button", { name: "Participate (1 action)" })
    .first();
  const participateResponse = page.waitForResponse(
    (response) =>
      response.url().includes("/api/civil-society/") && response.request().method() === "POST",
    { timeout: 15000 }
  );
  await activeParticipate.click();
  const response = await participateResponse;
  await page.getByText(/Participation recorded for/).waitFor({ timeout: 15000 });
  const body = await response.json().catch(() => ({}));
  const joined = await db.collection("civilSocietyCivicEvents").findOne({ _id: targetEvent._id });
  const actor = await db.collection("characters").findOne({ _id: amara._id });
  const rsvpDetail = {
    status: response.status(),
    response: body,
    eventTitle: joined?.title ?? null,
    participantsBefore: targetEvent.actualParticipants,
    participantsAfter: joined?.actualParticipants ?? null,
    amaraActionsBefore: amara.actions,
    amaraActionsAfter: actor?.actions ?? null,
  };
  check(
    "signed-in player RSVP in the browser persists participation through the API",
    response.status() === 200 &&
      joined?.actualParticipants === targetEvent.actualParticipants + 1 &&
      actor?.actions === amara.actions - 1 &&
      (joined.participantCharacterIds ?? []).some((id) => id.toString() === amara._id.toString()),
    rsvpDetail
  );
  report.rsvp = rsvpDetail;

  // Media desks tab.
  await page.getByRole("tab", { name: "Media desks" }).click();
  await page.getByText("Reports and editorials").waitFor({ timeout: 15000 });
  const mediaText = await textOf();
  check(
    "media desks tab separates factual reports from labeled editorials",
    mediaText.includes("The Valen Ledger") &&
      mediaText.includes("Valen Civic Review") &&
      /\bReport\b/.test(mediaText) &&
      /\bEditorial\b/.test(mediaText) &&
      /Factual reports cite persisted records/i.test(mediaText),
    { excerpt: mediaText.slice(0, 420) }
  );
  await shot("stage6-media-dark.png");

  // Light theme directory and opinion.
  await page.evaluate(() => window.localStorage.setItem("ahd-theme", "light"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByText("Organization directory").waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "light");
  await shot("stage6-directory-light.png");
  await page.getByRole("tab", { name: "Public opinion" }).click();
  await page.getByText("National sentiment, turn 82").waitFor({ timeout: 15000 });
  await shot("stage6-opinion-light.png");
  check(
    "light theme renders directory and opinion screens",
    (await page.locator("html").getAttribute("data-theme")) === "light",
    { theme: "light" }
  );

  // Media leader publishes an editorial through the newsroom form.
  await page.goto(`${base}/civil-society/valen-civic-review`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Newsroom" }).waitFor({ timeout: 30000 });
  const profileBefore = await textOf();
  check(
    "media organization profile exposes newsroom state and leader controls",
    profileBefore.includes("Valen Civic Review") &&
      profileBefore.includes("Publish an editorial") &&
      profileBefore.includes("Editorials this turn 0 of 1") &&
      profileBefore.includes("Membership and participation"),
    { excerpt: profileBefore.slice(0, 420) }
  );
  const editorialTitle = "A civic voice for working Valen";
  const editorialBody =
    "The town hall in Valen showed that residents want a wage floor, public services and a free press defended together. The Assembly should keep those commitments in view.";
  await page.getByLabel("Headline").fill(editorialTitle);
  await page.getByLabel("Editorial text").fill(editorialBody);
  const editorialResponse = page.waitForResponse(
    (response) =>
      response.url().includes("/api/civil-society/valen-civic-review/actions") &&
      response.request().method() === "POST",
    { timeout: 15000 }
  );
  await page.getByRole("button", { name: "Publish editorial (2 actions)" }).click();
  const postResponse = await editorialResponse;
  await page.getByText("Editorial published to the Chronicle.").waitFor({ timeout: 15000 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Newsroom" }).waitFor({ timeout: 30000 });
  const profileAfter = await textOf();
  check(
    "media leader publishes a labeled editorial in the browser and it appears in the outlet record",
    postResponse.status() === 200 &&
      profileAfter.includes(editorialTitle) &&
      /Editorial:/.test(profileAfter) &&
      /Editorials this turn 1 of 1/.test(profileAfter),
    { status: postResponse.status(), title: editorialTitle }
  );
  await shot("stage6-newsroom-light.png");

  // Chronicle lists the new editorial.
  await page.goto(`${base}/chronicle`, { waitUntil: "domcontentloaded" });
  await page.getByText(editorialTitle, { exact: false }).first().waitFor({ timeout: 30000 });
  const chronicleText = await textOf();
  check(
    "The Chronicle carries the persisted editorial alongside factual reports",
    chronicleText.includes(editorialTitle) && /News|Reports|Editorial/i.test(chronicleText),
    { excerpt: chronicleText.slice(0, 320) }
  );
  await shot("stage6-chronicle-light.png");

  // Mobile layout and navigation.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.localStorage.setItem("ahd-theme", "default"));
  await page.goto(`${base}/civil-society`, { waitUntil: "domcontentloaded" });
  await page.getByText("Organization directory").waitFor({ timeout: 30000 });
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  await page.getByRole("button", { name: "Open menu" }).click();
  const mobileMenuVisible = await page
    .locator("#lr-mobile-menu")
    .isVisible()
    .catch(() => false);
  await page.getByRole("button", { name: "Close menu" }).click();
  await page
    .locator("#lr-mobile-menu")
    .waitFor({ state: "hidden", timeout: 10000 })
    .catch(() => {});
  await page.getByRole("tab", { name: "Public opinion" }).click();
  await page.getByText("National sentiment, turn 82").waitFor({ timeout: 15000 });
  await shot("stage6-opinion-mobile.png");
  check(
    "mobile layout keeps navigation accessible and has no page-level horizontal overflow",
    mobileOverflow <= 1 && mobileMenuVisible,
    { mobileOverflow, mobileMenuVisible }
  );

  // Regional profile hydration diagnostic (carried Stage 5 warning).
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => window.localStorage.setItem("ahd-theme", "default"));
  await page.goto(`${base}/country/TER/region/FDV`, { waitUntil: "networkidle", timeout: 60000 });
  const regionText = await textOf();
  check(
    "regional profile renders Federal District of Valen live data",
    regionText.includes("Federal District of Valen") && regionText.includes("Population"),
    { excerpt: regionText.slice(0, 240) }
  );
  report.regionHydrationWarnings = report.hydrationWarnings.slice();

  // API payload consistency from the signed-in browser context.
  const apiResponse = await context.request.get(`${base}/api/civil-society`);
  const apiBody = await apiResponse.json();
  check(
    "civil society API returns seeded directory, opinion and media data to the signed-in browser",
    apiResponse.status() === 200 &&
      apiBody?.seeded === true &&
      apiBody?.organizations?.length >= 16 &&
      apiBody?.opinion?.turn === 82 &&
      Array.isArray(apiBody?.media) &&
      apiBody.media.length > 0,
    {
      status: apiResponse.status(),
      organizations: apiBody?.organizations?.length ?? null,
      media: apiBody?.media?.length ?? null,
      opinionTurn: apiBody?.opinion?.turn ?? null,
    }
  );

  check(
    "no failed network requests on the tested civil society, Chronicle and regional screens",
    report.failedRequests.length === 0,
    report.failedRequests
  );
  check(
    "no console errors on the tested civil society, Chronicle and regional screens",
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
