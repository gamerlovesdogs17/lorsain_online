#!/usr/bin/env node
/**
 * Fail if source stylesheets contain invalid UTF-8 (e.g. lone Windows-1252 0x97).
 * Prevents Turbopack from marking shell.css unparsable and dropping rules.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STYLE_ROOTS = [
  path.join(root, "apps", "web", "src", "styles"),
];

const failures = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) walk(full);
    else if (/\.(css|scss)$/i.test(name)) checkFile(full);
  }
}

function checkFile(file) {
  const buf = fs.readFileSync(file);
  const rel = path.relative(root, file).replace(/\\/g, "/");
  // Lone high bytes that are invalid as UTF-8 lead bytes without continuation
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b < 0x80) continue;
    if (b >= 0xc2 && b <= 0xdf) {
      if (i + 1 >= buf.length || (buf[i + 1] & 0xc0) !== 0x80) {
        failures.push({ file: rel, offset: i, byte: b.toString(16) });
        return;
      }
      i += 1;
      continue;
    }
    if (b >= 0xe0 && b <= 0xef) {
      if (
        i + 2 >= buf.length ||
        (buf[i + 1] & 0xc0) !== 0x80 ||
        (buf[i + 2] & 0xc0) !== 0x80
      ) {
        failures.push({ file: rel, offset: i, byte: b.toString(16) });
        return;
      }
      i += 2;
      continue;
    }
    if (b >= 0xf0 && b <= 0xf4) {
      if (
        i + 3 >= buf.length ||
        (buf[i + 1] & 0xc0) !== 0x80 ||
        (buf[i + 2] & 0xc0) !== 0x80 ||
        (buf[i + 3] & 0xc0) !== 0x80
      ) {
        failures.push({ file: rel, offset: i, byte: b.toString(16) });
        return;
      }
      i += 3;
      continue;
    }
    // Invalid UTF-8 (includes Windows-1252 0x80–0xBF used as single bytes, and 0xC0/C1/F5+)
    failures.push({ file: rel, offset: i, byte: `0x${b.toString(16)}` });
    return;
  }
  // Round-trip decode
  try {
    const text = buf.toString("utf8");
    if (text.includes("\uFFFD") && buf.includes(0xef) === false) {
      // replacement char without explicit EF BF BD in source is suspicious
    }
    Buffer.from(text, "utf8");
  } catch (e) {
    failures.push({ file: rel, offset: -1, byte: String(e) });
  }
}

for (const d of STYLE_ROOTS) walk(d);

if (failures.length) {
  console.error("UTF-8 stylesheet validation FAILED:");
  for (const f of failures) {
    console.error(`  ${f.file} @ ${f.offset}: byte ${f.byte}`);
  }
  console.error(
    "Invalid bytes cause Turbopack to drop entire CSS files (/* unparsable */).",
  );
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      checkedRoots: STYLE_ROOTS.map((d) => path.relative(root, d).replace(/\\/g, "/")),
    },
    null,
    2,
  ),
);
