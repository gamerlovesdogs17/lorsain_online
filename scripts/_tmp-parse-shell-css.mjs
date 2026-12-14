import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve("node_modules/.pnpm/lightningcss@1.33.0/node_modules/lightningcss");
const lightning = require(root);
const css = fs.readFileSync("apps/web/src/styles/shell.css");

try {
  const r = lightning.transform({
    filename: "shell.css",
    code: css,
    minify: false,
  });
  console.log("ok bytes", r.code.length);
} catch (e) {
  console.log("message:", e.message);
  console.log("fileName:", e.fileName);
  console.log("loc:", e.loc);
  console.log("data:", e.data);
  // binary search for first failing prefix
  const text = css.toString("utf8");
  const lines = text.split(/\n/);
  let lo = 1;
  let hi = lines.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const prefix = lines.slice(0, mid).join("\n");
    // close open braces roughly
    const open = (prefix.match(/\{/g) || []).length;
    const close = (prefix.match(/\}/g) || []).length;
    let padded = prefix;
    if (open > close) padded += "\n" + "}".repeat(open - close);
    try {
      lightning.transform({ filename: "shell.css", code: Buffer.from(padded), minify: false });
      lo = mid + 1;
    } catch {
      hi = mid;
    }
  }
  console.log("first failing around line", lo);
  const start = Math.max(0, lo - 8);
  const end = Math.min(lines.length, lo + 5);
  for (let i = start; i < end; i++) {
    console.log(String(i + 1).padStart(4), lines[i]);
  }
}
