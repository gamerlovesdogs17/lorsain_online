#!/usr/bin/env node
/**
 * Bundle the Living World horizon worker into plain JavaScript.
 *
 * Running the worker through tsx keeps a TypeScript transform cache and source
 * maps alive for the whole process. On the same cloned world the compiled
 * worker imported in about 0.4 s instead of 12.8 s and used about 490 MB RSS
 * instead of 1.3 GB after one turn.
 *
 * Output: .cache/living-world-worker/terena-living-world-horizon.mjs
 * Usage:
 *   node scripts/rebase/build-living-world-worker.mjs
 *   node --env-file=.env.local .cache/living-world-worker/terena-living-world-horizon.mjs \
 *     --database=lorsain-2-dev-terena-processing-living-world-<id> --through-turn=319 \
 *     --horizon-start-turn=79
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
  "[worker-build] run with: node --env-file=.env.local " +
    `${outfile} --database=lorsain-2-dev-terena-processing-living-world-<id> --through-turn=<T> --horizon-start-turn=79`
);
