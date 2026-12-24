#!/usr/bin/env node
/**
 * Read-only baseline measurements for the isolated Lorsain production builds.
 * No database writes, no server restarts, no authentication.
 */
import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";

const BASE = process.env.BASELINE_BASE_URL || "http://127.0.0.1:3019";
const PREVIEW = process.env.BASELINE_PREVIEW_URL || "http://127.0.0.1:3017";
const BUILD_DIR = path.resolve(process.env.BASELINE_BUILD_DIR || ".cache/lorsain-build");
const MONGO_URI = process.env.BASELINE_MONGO_URI || "mongodb://127.0.0.1:27018/?replicaSet=rs0";
const DATABASES = [
  "lorsain-2-dev-terena-owner-test-20261224-v2",
  "lorsain-2-dev-terena-processing-internal-alpha-20261223-p1",
];
const PAGES = [
  "/",
  "/country/ter",
  "/assembly",
  "/assembly/code",
  "/assembly/legislation",
  "/court",
  "/situation-room",
  "/elections",
  "/parties",
  "/economy",
  "/chronicle",
];
const PREVIEW_PAGES = ["/", "/country/ter", "/assembly/code", "/court"];
const AUTH_PAGES = ["/", "/assembly", "/assembly/code", "/court", "/politics", "/profile"];
const WARM_RUNS = 4;
const TIMEOUT_MS = 30_000;
const AUTH_EMAIL = process.env.BASELINE_EMAIL || "";
const AUTH_PASSWORD = process.env.BASELINE_PASSWORD || "";

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function round(value) {
  return Math.round(value * 10) / 10;
}

async function timedFetch(url, cookie = "") {
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const headers = { "accept-encoding": "gzip, br" };
    if (cookie) headers.cookie = cookie;
    const response = await fetch(url, {
      redirect: "manual",
      signal: controller.signal,
      headers,
    });
    const ttfbMs = performance.now() - started;
    const body = await response.arrayBuffer();
    return {
      status: response.status,
      ttfbMs: round(ttfbMs),
      totalMs: round(performance.now() - started),
      bytes: body.byteLength,
      contentEncoding: response.headers.get("content-encoding") || "identity",
      html: Buffer.from(body).toString("utf8"),
    };
  } finally {
    clearTimeout(timer);
  }
}

function summarize(runs) {
  const totals = runs.map((run) => run.totalMs);
  const ttfbs = runs.map((run) => run.ttfbMs);
  return {
    status: runs[0]?.status ?? 0,
    totalMs: round(runs[0]?.totalMs ?? 0),
    medianTotalMs: round(median(totals)),
    minTotalMs: round(Math.min(...totals)),
    maxTotalMs: round(Math.max(...totals)),
    medianTtfbMs: round(median(ttfbs)),
    bytes: runs[0]?.bytes ?? 0,
  };
}

/** Script URLs split by whether a modern browser executes them. */
function scriptStock(html) {
  const modern = new Set();
  const legacy = new Set();
  for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) {
    const src = tag.match(/\bsrc=["']([^"']+)["']/i)?.[1];
    if (!src || !/\.js(?:\?|$)/.test(src)) continue;
    if (/\bnoModule\b/i.test(tag)) legacy.add(src);
    else modern.add(src);
  }
  return { modern: [...modern], legacy: [...legacy] };
}

function assetStock(html) {
  const { modern } = scriptStock(html);
  const css = [...new Set(html.match(/\/_next\/static\/[^"'\\\s)]+\.css/g) ?? [])];
  return [...modern, ...css];
}

function assetBytes(urls) {
  let js = 0;
  let css = 0;
  let jsFiles = 0;
  let cssFiles = 0;
  const missing = [];
  for (const url of urls) {
    const relative = url.replace(/^\/_next\/static\//, "");
    const file = path.join(BUILD_DIR, "static", relative);
    try {
      const size = fs.statSync(file).size;
      if (url.endsWith(".js")) {
        js += size;
        jsFiles += 1;
      } else {
        css += size;
        cssFiles += 1;
      }
    } catch {
      missing.push(url);
    }
  }
  return { jsFiles, cssFiles, jsBytes: js, cssBytes: css, missing };
}

async function loginCookie(baseUrl, email, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error(`Login failed with HTTP ${response.status}`);
  const setCookie = response.headers.get("set-cookie") || "";
  return setCookie.split(";")[0] || "";
}

async function measureTarget(label, baseUrl, routes, cookie = "") {
  const results = [];
  for (const route of routes) {
    const url = `${baseUrl}${route}`;
    let first;
    try {
      first = await timedFetch(url, cookie);
    } catch (error) {
      results.push({ route, error: error instanceof Error ? error.message : String(error) });
      continue;
    }
    const warm = [];
    for (let i = 0; i < WARM_RUNS; i += 1) {
      warm.push(await timedFetch(url, cookie));
    }
    const assets = assetStock(first.html);
    const stock = assetBytes(assets);
    const legacyStock = assetBytes(scriptStock(first.html).legacy);
    results.push({
      route,
      first: summarize([first]),
      warm: summarize(warm),
      assets: {
        jsFiles: stock.jsFiles,
        cssFiles: stock.cssFiles,
        jsBytes: stock.jsBytes,
        cssBytes: stock.cssBytes,
        legacyPolyfillFiles: legacyStock.jsFiles,
        legacyPolyfillBytes: legacyStock.jsBytes,
        missing: stock.missing.length,
      },
    });
  }
  return { label, baseUrl, runsPerPage: WARM_RUNS, pages: results };
}

function staticBuildTotals(dir) {
  const totals = {};
  if (!fs.existsSync(dir)) return { present: false };
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const ext = path.extname(entry.name) || "other";
        totals[ext] ??= { files: 0, bytes: 0 };
        totals[ext].files += 1;
        totals[ext].bytes += fs.statSync(full).size;
      }
    }
  };
  walk(dir);
  return { present: true, directory: dir, byExtension: totals };
}

async function databaseStats() {
  const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 6000 });
  try {
    await client.connect();
    const rows = [];
    for (const name of DATABASES) {
      try {
        const stats = await client.db(name).stats();
        rows.push({
          database: name,
          dataSizeMB: round(stats.dataSize / 1048576),
          storageSizeMB: round(stats.storageSize / 1048576),
          indexSizeMB: round(stats.indexSize / 1048576),
          totalSizeMB: round(stats.totalSize / 1048576),
          objects: stats.objects,
          collections: stats.collections,
          indexes: stats.indexes,
          avgObjectBytes: stats.avgObjSize,
        });
      } catch (error) {
        rows.push({
          database: name,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return rows;
  } catch (error) {
    return [{ error: error instanceof Error ? error.message : String(error) }];
  } finally {
    await client.close().catch(() => {});
  }
}

const output = {
  measuredAt: new Date().toISOString(),
  environment: {
    platform: process.platform,
    node: process.version,
    loopbackOnly: true,
    note: "Local isolated production build; loopback timings exclude network latency, CDN and TLS.",
  },
  primary: await measureTarget("owner-test isolated build", BASE, PAGES),
  preview: await measureTarget("preview isolated build", PREVIEW, PREVIEW_PAGES),
  staticBuild: staticBuildTotals(path.join(BUILD_DIR, "static")),
  databases: await databaseStats(),
};
if (AUTH_EMAIL && AUTH_PASSWORD) {
  try {
    const cookie = await loginCookie(BASE, AUTH_EMAIL, AUTH_PASSWORD);
    output.authenticated = await measureTarget("owner-test signed-in", BASE, AUTH_PAGES, cookie);
  } catch (error) {
    output.authenticated = { error: error instanceof Error ? error.message : String(error) };
  }
}

console.log(JSON.stringify(output, null, 2));
if (process.argv.includes("--write")) {
  const out = path.resolve(".cache/baseline-measure.json");
  fs.writeFileSync(out, `${JSON.stringify(output, null, 2)}\n`);
  console.error(`Wrote ${out}`);
}
