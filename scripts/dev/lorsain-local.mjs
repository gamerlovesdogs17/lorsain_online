import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import {
  loadProfile,
  localEnvironment,
  root,
  localDirectory,
  readJson,
  writeJson,
} from "./profile.mjs";
import { nodeVersionSupported } from "./rules.mjs";
import {
  inspectMongo,
  inspectApp,
  portOpen,
  initializeFreshReplica,
  saveQaCheckpoint,
} from "./probes.mjs";
import {
  locateMongo,
  listenerPids,
  requestService,
  serviceKey,
  launchSupervisor,
  stateFile,
} from "./services.mjs";
import { checkInstalledPackages, describeRuntimeFailure } from "../rebase/check-local-runtime.mjs";
import { patchMongoTransactionCursors } from "../install/patch-mongodb-transaction-cursors.mjs";
import { patchLightweightChartGestures } from "../install/patch-lightweight-chart-gestures.mjs";

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const action = args.shift() || "start";
const profileIndex = args.indexOf("--profile");
const profile = loadProfile(profileIndex >= 0 ? args[profileIndex + 1] : "qa");
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, label, budget = 120000) {
  const deadline = Date.now() + budget;
  let failure;
  while (Date.now() < deadline) {
    try {
      return await check();
    } catch (error) {
      if (["EACCES", "EPERM"].includes(error.code ?? error.cause?.code)) throw error;
      failure = error;
      await pause(1000);
    }
  }
  throw new Error(label + " did not become ready: " + describeRuntimeFailure(failure));
}

function dependencyStatus() {
  if (!nodeVersionSupported(process.versions.node))
    throw new Error("Unsupported Node.js; use the package.json engine range");
  const findings = checkInstalledPackages(root);
  if (findings.length)
    throw new Error(
      findings.length + " locked dependency findings; run Setup Lorsain.bat --install-dependencies"
    );
  patchMongoTransactionCursors(path.dirname(require.resolve("mongodb/package.json")), {
    checkOnly: true,
  });
  patchLightweightChartGestures(path.dirname(require.resolve("lightweight-charts/package.json")), {
    checkOnly: true,
  });
}

async function serviceStatus(service) {
  const key = serviceKey(service, profile);
  try {
    return { owned: true, ...(await requestService(key)) };
  } catch {
    const file = stateFile(key);
    return { owned: false, previous: fs.existsSync(file) ? readJson(file) : null };
  }
}

async function start() {
  dependencyStatus();
  localEnvironment(profile);
  const storage = path.resolve(root, profile.dataDirectory);
  const mongoWasOpen = await portOpen(27018);
  if (!mongoWasOpen) {
    const existing = fs.existsSync(storage) ? fs.readdirSync(storage) : [];
    const fresh = existing.length === 0;
    if (fresh && !profile.freshStorage)
      throw new Error(
        "Storage is empty; explicitly designate freshStorage in this ignored profile before first initialization"
      );
    fs.mkdirSync(storage, { recursive: true });
    launchSupervisor("mongo", profile, locateMongo(), fresh);
    await waitFor(() => requestService(serviceKey("mongo", profile)), "MongoDB supervisor", 20000);
    await waitFor(async () => {
      const status = await inspectMongo(profile, { allowUninitialized: true });
      if (!status.initialized) {
        const owner = await requestService(serviceKey("mongo", profile));
        if (!profile.freshStorage || !fresh || owner.freshStorage !== true)
          throw new Error("Refusing to initialize an unknown existing MongoDB service");
        await initializeFreshReplica(profile);
      }
      return inspectMongo(profile);
    }, "Writable rs0");
  }
  const database = await inspectMongo(profile);
  console.log(
    "MongoDB: writable rs0, correct storage, transaction verified; " +
      (mongoWasOpen ? "reused" : "managed")
  );
  if (!(await portOpen(profile.appPort))) {
    launchSupervisor("web", profile, process.execPath);
    await waitFor(() => requestService(serviceKey("web", profile)), "Next.js supervisor", 20000);
  }
  const app = await waitFor(() => inspectApp(profile), "Verified HTTP application", 180000);
  await saveQaCheckpoint(profile);
  writeJson(path.join(localDirectory, profile.id + "-checks.json"), { database, app });
  console.log(
    "Application: / " +
      app.responses["/"] +
      ", /login " +
      app.responses["/login"] +
      "; database " +
      app.database
  );
  console.log("Ready: http://127.0.0.1:" + profile.appPort + " (no bootstrap or reset)");
  if (args.includes("--open-browser") && process.platform === "win32")
    spawn("explorer.exe", ["http://127.0.0.1:" + profile.appPort], {
      windowsHide: true,
      stdio: "ignore",
    }).unref();
}

async function check() {
  const report = {
    profile: profile.id,
    database: profile.database,
    checkedAt: new Date().toISOString(),
  };
  try {
    dependencyStatus();
    report.dependencies = "ready";
  } catch (error) {
    report.dependencies = error.message;
  }
  try {
    report.mongo = await inspectMongo(profile);
  } catch (error) {
    report.mongo = { error: describeRuntimeFailure(error) };
  }
  try {
    report.app = await inspectApp(profile);
  } catch (error) {
    report.app = { error: error.message };
  }
  report.processes = {
    mongo: { ...(await serviceStatus("mongo")), listeners: await listenerPids(27018) },
    web: { ...(await serviceStatus("web")), listeners: await listenerPids(profile.appPort) },
  };
  try {
    report.mongoExecutable = locateMongo();
    const { chromium } = require("playwright");
    report.chromium = fs.existsSync(chromium.executablePath())
      ? "installed"
      : "matching executable absent";
  } catch {
    report.chromium = "unavailable";
  }
  const last = path.join(localDirectory, profile.id + "-checks.json");
  report.previousSuccessfulChecks = fs.existsSync(last) ? readJson(last).app?.checkedAt : null;
  writeJson(path.join(localDirectory, profile.id + "-status.json"), report);
  console.log(JSON.stringify(report, null, 2));
  if (report.dependencies !== "ready" || report.mongo.error || report.app.error)
    process.exitCode = 1;
}

async function stop() {
  const web = await serviceStatus("web");
  if (web.owned) {
    await requestService(serviceKey("web", profile), "stop");
    await waitFor(
      async () => {
        if (await portOpen(profile.appPort)) throw new Error("Next.js is still listening");
      },
      "Next.js shutdown",
      20000
    );
    console.log("Stopped the tool-owned Next.js process tree");
  } else if (await portOpen(profile.appPort)) {
    console.log(
      "Next.js is externally owned; stop its original terminal if desired. It was left running."
    );
  }
  const otherWeb = fs.existsSync(path.join(localDirectory, "services"))
    ? fs
        .readdirSync(path.join(localDirectory, "services"))
        .filter((name) => name.startsWith("web-") && name.endsWith(".json"))
    : [];
  for (const file of otherWeb) {
    const key = file.slice(0, -5);
    try {
      const other = await requestService(key);
      if (other.desired === "running" && other.childPid) {
        console.log("MongoDB retained for a running managed application");
        return;
      }
    } catch {
      /* An absent supervisor owns no live child. */
    }
  }
  if (await portOpen(profile.appPort)) return;
  const mongo = await serviceStatus("mongo");
  if (mongo.owned) {
    await requestService(serviceKey("mongo", profile), "stop");
    await waitFor(
      async () => {
        if (await portOpen(27018)) throw new Error("MongoDB is still listening");
      },
      "MongoDB shutdown",
      20000
    );
    console.log("Stopped the tool-owned MongoDB process; storage retained");
  } else console.log("MongoDB is externally owned or stopped; no database process was terminated.");
}

function setup() {
  console.log(
    "Node.js " + process.version + "; profiles: " + path.join(localDirectory, "profiles")
  );
  if (!nodeVersionSupported(process.versions.node)) throw new Error("Unsupported Node.js engine");
  if (args.includes("--install-dependencies")) {
    const command = process.platform === "win32" ? "npm.cmd" : "npm";
    const result = spawnSync(command, ["ci"], {
      cwd: root,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    if (result.status !== 0)
      throw new Error("Locked dependency setup failed; inspect the installer output");
  }
  dependencyStatus();
  console.log("MongoDB: " + locateMongo());
  const { chromium } = require("playwright");
  if (fs.existsSync(chromium.executablePath())) console.log("Matching Chromium already installed");
  else if (args.includes("--install-browser")) {
    const result = spawnSync(
      process.execPath,
      [path.join(root, "node_modules/playwright/cli.js"), "install", "chromium"],
      {
        cwd: root,
        stdio: "inherit",
      }
    );
    if (result.status !== 0)
      throw new Error("Chromium setup failed; no version changes were requested");
  } else console.log("Chromium absent. Optional setup: Setup Lorsain.bat --install-browser");
  console.log(
    "Offline startup does not install packages or browsers. Existing local secrets are retained."
  );
}

try {
  if (action === "start") await start();
  else if (action === "check") await check();
  else if (action === "stop") await stop();
  else if (action === "setup") setup();
  else if (action === "commit") await import("./review-commit.mjs");
  else throw new Error("Use start, stop, check, setup or commit");
} catch (error) {
  console.error("Lorsain: " + error.message);
  console.error("No world was reset. Check ignored logs in " + path.join(localDirectory, "logs"));
  process.exitCode = 1;
}
