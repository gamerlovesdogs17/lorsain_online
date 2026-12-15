import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export function checkInstalledPackages(directory, platform = process.platform) {
  const readJson = (file) => JSON.parse(readFileSync(join(directory, file), "utf8"));
  const pkg = readJson("package.json");
  const lock = readJson("package-lock.json");
  return Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).flatMap((name) => {
    const location = `node_modules/${name}`;
    const expected = lock.packages[location]?.version;
    let installed;
    try {
      installed = readJson(`${location}/package.json`);
    } catch {
      return [{ name, problem: "missing or invalid package metadata", expected }];
    }
    const findings = [];
    if (!expected || installed.version !== expected)
      findings.push({
        name,
        problem: "locked version mismatch",
        expected,
        actual: installed.version,
      });
    const bins =
      typeof installed.bin === "string"
        ? { [name.split("/").at(-1)]: installed.bin }
        : (installed.bin ?? {});
    for (const [command, entry] of Object.entries(bins)) {
      if (!existsSync(join(directory, location, entry)))
        findings.push({ name, problem: `missing CLI entry: ${entry}`, expected });
      const shim = `node_modules/.bin/${command}${platform === "win32" ? ".cmd" : ""}`;
      if (!existsSync(join(directory, shim)))
        findings.push({ name, problem: `missing executable shim: ${command}`, expected });
    }
    return findings;
  });
}

export function localMongoTarget(database) {
  if (!/^lorsain-2-(dev|vacant|test)(-[a-z0-9-]+)?$/.test(database))
    throw new Error(
      "Use a local development database named lorsain-2-dev, lorsain-2-vacant or lorsain-2-test (optional suffix)."
    );
  return `mongodb://127.0.0.1:27018/${database}?replicaSet=rs0`;
}

async function checkMongo(database, require) {
  const uri = localMongoTarget(database);
  const { MongoClient } = require("mongodb");
  const client = new MongoClient(uri, { connectTimeoutMS: 3000, serverSelectionTimeoutMS: 3000 });
  try {
    await client.connect();
    const hello = await client.db("admin").command({ hello: 1 });
    assertLocalReplicaPrimary(hello);
    const session = client.startSession();
    try {
      await session.withTransaction(
        async () => {
          await client
            .db(database)
            .collection("gameState")
            .findOne({ _id: "current" }, { session, projection: { preset: 1, currentTurn: 1 } });
        },
        { maxCommitTimeMS: 3000, timeoutMS: 5000 }
      );
    } finally {
      await session.endSession();
    }
    return "rs0 primary and read-only transaction verified; world initialization not checked";
  } finally {
    await client.close();
  }
}

export function assertLocalReplicaPrimary(hello) {
  if (hello.setName !== "rs0") throw new Error("Expected isolated replica set rs0");
  if (hello.isWritablePrimary !== true) throw new Error("Replica set rs0 has no writable primary");
}

/** Report actionable categories without exposing arbitrary error text or connection credentials. */
export function describeRuntimeFailure(error) {
  const diagnostic = [error?.message, error?.cause?.code, error?.cause?.message].join(" ");
  const code = /\b(EACCES|EPERM|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ENOENT|EADDRINUSE)\b/.exec(
    diagnostic
  )?.[1];
  const name = /^[A-Za-z][A-Za-z0-9]*$/.test(error?.name ?? "") ? error.name : "Error";
  let reason = "See LOCAL_STARTUP_GUIDE.md";
  if (/executable doesn.t exist|browser.*not found/i.test(diagnostic))
    reason =
      "Playwright browser executable missing; run node node_modules/playwright/cli.js install chromium in your local terminal";
  else if (/Expected isolated replica set rs0/.test(diagnostic))
    reason = "Local server is not configured as replica set rs0";
  else if (/Replica set rs0 has no writable primary/.test(diagnostic))
    reason = "Wait for local rs0 primary election before bootstrap";
  else if (code === "ECONNREFUSED")
    reason = "No accepting local service; start the requested MongoDB or application process";
  else if (code === "ETIMEDOUT")
    reason = "Local service connection timed out; startup is not verified";
  else if (code === "EACCES" || code === "EPERM")
    reason = "Execution environment denied access; use the authorized local terminal";
  return `${name}${code ? ` (${code})` : ""}; ${reason}`;
}

export async function runLocalRuntimeCheck(args = process.argv.slice(2)) {
  const supported = args.every(
    (arg) =>
      ["--mongo", "--browser", "--network", "--app"].includes(arg) || arg.startsWith("--database=")
  );
  if (!supported)
    throw new Error("Use --mongo, --browser, --network, --app or --database=<local name>.");
  const database = args.find((arg) => arg.startsWith("--database="))?.slice(11) ?? "lorsain-2-dev";
  localMongoTarget(database);
  const require = createRequire(join(root, "package.json"));
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const rows = [
    {
      check: "Node.js",
      status: "INFO",
      detail: `${process.version}; package engine: ${pkg.engines.node}`,
    },
  ];
  const findings = checkInstalledPackages(root);
  rows.push({
    check: "Locked direct dependencies / CLI files",
    status: findings.length ? "FAIL" : "PASS",
    detail: findings.length
      ? findings
      : "Metadata, exact versions, CLI entries and shims present; transitive integrity not established",
  });
  const check = async (name, enabled, action) => {
    if (!enabled) {
      rows.push({ check: name, status: "SKIP", detail: "Not requested" });
      return;
    }
    try {
      rows.push({ check: name, status: "PASS", detail: await action() });
    } catch (error) {
      rows.push({ check: name, status: "FAIL", detail: describeRuntimeFailure(error) });
    }
  };
  await check("Local MongoDB / transaction", args.includes("--mongo"), () =>
    checkMongo(database, require)
  );
  await check("Playwright Chromium launch", args.includes("--browser"), async () => {
    const { chromium } = require("playwright");
    const browser = await chromium.launch({ headless: true, timeout: 8000 });
    await browser.close();
    return "Chromium launched and closed; no gameplay demonstrated";
  });
  await check("npm registry", args.includes("--network"), async () => {
    const response = await fetch("https://registry.npmjs.org/-/ping", {
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`Registry HTTP ${response.status}`);
    return "Registry reachable; package installation not performed";
  });
  await check("Local application HTTP", args.includes("--app"), async () => {
    const response = await fetch("http://127.0.0.1:3000/", {
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Application HTTP ${response.status}`);
    await response.body?.cancel();
    return "Landing route returned HTTP success; authentication and gameplay not checked";
  });
  return { rows, exitCode: rows.some((row) => row.status === "FAIL") ? 1 : 0 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await runLocalRuntimeCheck();
    console.log(JSON.stringify(result.rows, null, 2));
    process.exitCode = result.exitCode;
  } catch (error) {
    console.error(describeRuntimeFailure(error));
    process.exitCode = 1;
  }
}
