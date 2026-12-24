#!/usr/bin/env node
/**
 * Bundle the production turn worker so it runs without tsx and its transform
 * cache. Output: .cache/turn-worker/turn-worker.mjs
 * Usage: run this script, then start with CRON_OWNER=worker and
 * `node --optimize-for-size --max-old-space-size=400 --max-semi-space-size=32`.
 */
import { build } from "esbuild";
import { mkdirSync } from "node:fs";

const outdir = ".cache/turn-worker";
mkdirSync(outdir, { recursive: true });
const outfile = `${outdir}/turn-worker.mjs`;

const result = await build({
  entryPoints: ["scripts/turn-worker.ts"],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  minify: true,
  legalComments: "none",
  treeShaking: true,
  packages: "external",
  alias: {
    "@": "./src",
    "next/constants": "next/constants.js",
    "next/headers": "next/headers.js",
    "next/server": "next/server.js",
  },
  logLevel: "info",
  metafile: true,
});

const bytes = Object.values(result.metafile.outputs).reduce(
  (sum, output) => sum + (output.bytes ?? 0),
  0
);
console.log(`[turn-worker-build] wrote ${outfile} (${(bytes / 1048576).toFixed(1)} MiB)`);
console.log(
  "[turn-worker-build] run with: NODE_ENV=production CRON_OWNER=worker node " +
    "--optimize-for-size --max-old-space-size=400 --max-semi-space-size=32 " +
    outfile
);
