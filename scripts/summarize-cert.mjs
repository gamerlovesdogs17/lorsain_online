import fs from "node:fs";
import path from "node:path";

const root = path.resolve(".");
const fonts = fs
  .readdirSync("apps/web/public/fonts")
  .filter((f) => f.endsWith(".woff2"))
  .map((f) => ({
    f,
    kib: +(fs.statSync(`apps/web/public/fonts/${f}`).size / 1024).toFixed(1),
    initial: f.includes("-latin-") && !f.includes("latin-ext"),
  }));
const initial = fonts.filter((x) => x.initial);
const perf = JSON.parse(fs.readFileSync("docs/qa/phase1/perf-production.json", "utf8"));
const home = perf.pages.find((p) => p.route === "/" && p.mode === "cold");
const e2e = JSON.parse(fs.readFileSync("docs/qa/phase1/e2e/e2e-results.json", "utf8"));
const constCount = (
  fs.readFileSync("packages/content/src/generated/constituency-map-paths.ts", "utf8").match(/"id": "C/g) || []
).length;

const summary = {
  fontsOnDiskInitialKiB: +(initial.reduce((s, x) => s + x.kib, 0)).toFixed(1),
  fontsOnDisk: initial,
  coldHomeFontWireKiB: +(home.fontWireBytes / 1024).toFixed(1),
  coldHomeWireKiB: +(home.totalWireBytes / 1024).toFixed(1),
  coldHomeByBucket: home.byBucket,
  e2ePassed: e2e.results.filter((r) => r.ok).length,
  e2eTotal: e2e.results.length,
  constituencyPaths: constCount,
  perfPages: perf.pages.map((p) => ({
    route: p.route,
    mode: p.mode,
    wireKiB: +(p.totalWireBytes / 1024).toFixed(1),
    fontsKiB: +(p.fontWireBytes / 1024).toFixed(1),
    images: p.imageCount,
  })),
};
fs.writeFileSync("docs/qa/phase1/cert-summary.json", JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
