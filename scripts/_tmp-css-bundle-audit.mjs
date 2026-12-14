import http from "node:http";
import fs from "node:fs";

function get(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let d = "";
        res.on("data", (c) => (d += c));
        res.on("end", () => resolve(d));
      })
      .on("error", reject);
  });
}

const BASE = process.env.BASE || "http://127.0.0.1:3010";
const html = await get(BASE + "/");
const link = html.match(/rel="stylesheet"[^>]+href="([^"]+)"/) || html.match(/href="([^"]+\.css[^"]*)"/);
const href = link?.[1];
if (!href) {
  console.log("no css link; link tags:");
  for (const m of html.matchAll(/<link[^>]+>/g)) console.log(m[0].slice(0, 240));
  process.exit(1);
}
const css = await get(href.startsWith("http") ? href : BASE + href);
fs.writeFileSync("docs/phase10/visual-evidence/_bundle-audit.css", css);
console.log("href", href);
console.log("bytes", css.length);

// Extract source file markers from turbopack css
const markers = [...css.matchAll(/\/\* \[project\]\/([^\]]+) \[[^\]]+\] \(css\) \*\//g)].map((m) => m[1]);
console.log("source markers", markers);

const selectors = [
  ".lo-shell",
  ".lo-nav",
  ".lo-nav-inner",
  ".lo-nav-links",
  ".lo-nav-link",
  ".lo-nav-toggle",
  ".lo-nav-tools",
  ".lo-nav-auth",
  ".lo-main",
  ".lo-btn",
  ".lo-btn-primary",
  ".lo-skip-link",
  ".lo-global-search",
  ".lo-player-pill",
  ".lo-hero-e",
  ".lo-floor-desk",
  ".lo-discovery-chips",
  ".lo-portfolio-stat-grid",
  "display: flex",
  "display:flex",
  "list-style: none",
  "list-style:none",
];
for (const s of selectors) console.log(JSON.stringify(s), css.includes(s));

// Count how many .lo- classes from shell.css appear in bundle
const shell = fs.readFileSync("apps/web/src/styles/shell.css", "utf8");
const shellClasses = [...new Set([...shell.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map((m) => m[1]))];
const present = shellClasses.filter((c) => css.includes("." + c));
const missing = shellClasses.filter((c) => !css.includes("." + c));
console.log("shell class count", shellClasses.length, "present", present.length, "missing", missing.length);
console.log("missing sample", missing.slice(0, 60).join(", "));
console.log("present sample", present.slice(0, 40).join(", "));

// Show first 500 chars after shell marker
const shellIdx = css.indexOf("shell.css");
console.log("shell marker idx", shellIdx);
if (shellIdx >= 0) console.log("around shell marker:\n", css.slice(Math.max(0, shellIdx - 80), shellIdx + 400));
