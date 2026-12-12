#!/usr/bin/env node
/** Production transfer measurement with Content-Encoding awareness (prefer BASE_URL=compressed proxy). */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3012";
const out = path.join(root, "docs", "qa", "phase1", "perf-production.json");

function classify(url, type) {
  if (url.includes("/fonts/") || type === "font") return "fonts";
  if (type === "stylesheet" || url.endsWith(".css")) return "css";
  if (type === "script" || url.includes("/_next/static/chunks")) return "javascript";
  if (type === "image" || /\.(webp|png|jpe?g|gif|svg)(\?|$)/i.test(url)) return "images";
  if (url.includes("map-paths") || url.includes("/geo") || type === "fetch" && url.includes("geo"))
    return "geographic";
  if (url.includes("/api/")) return "api";
  if (type === "document") return "document";
  return "other";
}

async function measure(page, url, { clearCache = true } = {}) {
  if (clearCache) {
    const client = await page.context().newCDPSession(page);
    await client.send("Network.clearBrowserCache");
  }

  const rows = [];
  const handler = async (res) => {
    try {
      const req = res.request();
      const h = res.headers();
      const enc = h["content-encoding"] ?? "";
      const cl = h["content-length"] ? Number(h["content-length"]) : null;
      let decoded = 0;
      try {
        decoded = (await res.body()).length;
      } catch {
        decoded = 0;
      }
      const wire = cl ?? decoded;
      rows.push({
        url: res.url().replace(BASE, ""),
        type: req.resourceType(),
        bucket: classify(res.url(), req.resourceType()),
        status: res.status(),
        encoding: enc || "identity",
        contentLength: cl,
        decodedBytes: decoded,
        wireEstimate: wire,
      });
    } catch {
      /* ignore */
    }
  };
  page.on("response", handler);
  await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 });
  page.off("response", handler);

  const totalWire = rows.reduce((s, r) => s + (r.wireEstimate || 0), 0);
  const totalDecoded = rows.reduce((s, r) => s + (r.decodedBytes || 0), 0);
  const byType = {};
  const byBucket = {};
  for (const r of rows) {
    byType[r.type] ??= { wire: 0, decoded: 0, count: 0 };
    byType[r.type].wire += r.wireEstimate || 0;
    byType[r.type].decoded += r.decodedBytes || 0;
    byType[r.type].count += 1;
    byBucket[r.bucket] ??= { wire: 0, decoded: 0, count: 0 };
    byBucket[r.bucket].wire += r.wireEstimate || 0;
    byBucket[r.bucket].decoded += r.decodedBytes || 0;
    byBucket[r.bucket].count += 1;
  }
  const fonts = rows.filter((r) => r.bucket === "fonts");
  const imgs = rows.filter((r) => r.bucket === "images");
  return {
    url,
    requestCount: rows.length,
    totalWireBytes: totalWire,
    totalDecodedBytes: totalDecoded,
    byType,
    byBucket,
    fontCount: fonts.length,
    fontWireBytes: fonts.reduce((s, r) => s + (r.wireEstimate || 0), 0),
    fontUrls: fonts.map((f) => ({ url: f.url, wire: f.wireEstimate, enc: f.encoding })),
    imageCount: imgs.length,
    imageWireBytes: imgs.reduce((s, r) => s + (r.wireEstimate || 0), 0),
    resources: rows,
  };
}

function kib(n) {
  return `${(n / 1024).toFixed(1)} KiB`;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const report = {
    base: BASE,
    capturedAt: new Date().toISOString(),
    method: "Playwright network + Content-Length after gzip/br proxy",
    limitations:
      "Local compressed reverse proxy (scripts/serve-compressed.mjs) in front of next start — not a CDN; brotli/gzip applied to full upstream buffers.",
    pages: [],
  };

  const publicRoutes = ["/", "/login", "/register", "/assembly", "/elections", "/politicians/sera-vollen"];
  for (const route of publicRoutes) {
    const cold = await measure(page, BASE + route, { clearCache: true });
    report.pages.push({ route, mode: "cold", ...cold });
    console.log(
      `cold ${route}: wire≈${kib(cold.totalWireBytes)} decoded=${kib(cold.totalDecodedBytes)} fonts=${kib(cold.fontWireBytes)} (${cold.fontCount}) imgs=${cold.imageCount}`,
    );
  }

  await measure(page, BASE + "/", { clearCache: true });
  const warm = await measure(page, BASE + "/assembly", { clearCache: false });
  report.pages.push({ route: "/assembly", mode: "warm-from-home", ...warm });
  console.log(`warm /assembly: wire≈${kib(warm.totalWireBytes)} req=${warm.requestCount}`);

  // Idle traffic sample
  await page.waitForTimeout(3000);
  const idleReqs = [];
  page.on("request", (req) => idleReqs.push(req.url()));
  await page.waitForTimeout(5000);
  page.removeAllListeners("request");
  report.idleBrowserRequests = idleReqs;
  console.log(`idle 5s extra requests: ${idleReqs.length}`);

  const npc = report.pages.find((p) => p.route.includes("sera-vollen"));
  if (npc && npc.imageCount > 0) {
    console.warn("WARNING: NPC profile issued image requests:", npc.imageCount);
  } else {
    console.log("✓ NPC profile issued 0 image requests");
  }

  const home = report.pages.find((p) => p.route === "/" && p.mode === "cold");
  if (home) {
    console.log("Cold home font transfer:", kib(home.fontWireBytes), home.fontUrls);
  }

  fs.mkdirSync(path.dirname(out), { recursive: true });
  // Slim resources in saved file for readability
  const slim = {
    ...report,
    pages: report.pages.map(({ resources, ...rest }) => ({
      ...rest,
      sampleResources: (resources ?? []).slice(0, 40),
    })),
  };
  fs.writeFileSync(out, JSON.stringify(slim, null, 2));
  await browser.close();
  console.log("Wrote", out);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
