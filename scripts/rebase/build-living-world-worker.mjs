#!/usr/bin/env node
/**
 * Bundle the Living World horizon worker into plain JavaScript so a worker
 * process does not retain a TypeScript transform cache and source maps.
 * Output: .cache/living-world-worker/terena-living-world-horizon.mjs
 * Usage: run this script, then execute the output with node --optimize-for-size
 * --max-old-space-size=400 --env-file=.env.local and --database=<name>
 * --through-turn=<turn> --horizon-start-turn=<turn>.
 */
import { build } from "esbuild";
import { mkdirSync } from "node:fs";

const outdir = ".cache/living-world-worker";
mkdirSync(outdir, { recursive: true });
const outfile = `${outdir}/terena-living-world-horizon.mjs`;

const result = await build({
  entryPoints: ["scripts/rebase/terena-living-world-horizon.mts"],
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
console.log(`[worker-build] wrote ${outfile} (${(bytes / 1048576).toFixed(1)} MiB)`);
console.log(
  "[worker-build] run with: node --optimize-for-size --max-old-space-size=400 --env-file=.env.local " +
    `${outfile} --database=lorsain-2-dev-terena-processing-living-world-<id> --through-turn=<T> --horizon-start-turn=79`
);
