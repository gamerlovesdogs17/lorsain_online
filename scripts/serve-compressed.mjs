#!/usr/bin/env node
/**
 * Representative local production static+Next server with gzip.
 * Limitations: not a full CDN; compression via compression middleware on Next custom server.
 *
 * Prefer: node scripts/serve-compressed.mjs  (wraps next start with compression)
 *
 * For Phase 1 cert we use Playwright against `next start` behind this gzip proxy.
 */
import http from "node:http";
import { createGzip, createBrotliCompress, constants as zlibConstants } from "node:zlib";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

const TARGET = process.env.UPSTREAM_URL ?? "http://127.0.0.1:3011";
const PORT = Number(process.env.COMPRESS_PORT ?? 3012);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", TARGET);
  const headers = { ...req.headers, host: url.host };
  delete headers["accept-encoding"]; // we control encoding to client

  const upstream = await fetch(url, {
    method: req.method,
    headers,
    body: ["GET", "HEAD"].includes(req.method ?? "GET") ? undefined : req,
    duplex: "half",
    redirect: "manual",
  }).catch((err) => {
    res.statusCode = 502;
    res.end(String(err));
    return null;
  });
  if (!upstream) return;

  const accept = String(req.headers["accept-encoding"] ?? "");
  const buf = Buffer.from(await upstream.arrayBuffer());
  const outHeaders = {};
  upstream.headers.forEach((v, k) => {
    if (["content-encoding", "content-length", "transfer-encoding"].includes(k)) return;
    outHeaders[k] = v;
  });

  let body = buf;
  if (accept.includes("br")) {
    const { brotliCompressSync } = await import("node:zlib");
    body = brotliCompressSync(buf, {
      params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 },
    });
    outHeaders["content-encoding"] = "br";
  } else if (accept.includes("gzip")) {
    const { gzipSync } = await import("node:zlib");
    body = gzipSync(buf, { level: 6 });
    outHeaders["content-encoding"] = "gzip";
  }
  outHeaders["content-length"] = String(body.length);
  outHeaders["vary"] = "Accept-Encoding";

  res.writeHead(upstream.status, outHeaders);
  res.end(body);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Compressed proxy http://127.0.0.1:${PORT} → ${TARGET}`);
});
