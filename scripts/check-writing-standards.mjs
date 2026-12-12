#!/usr/bin/env node
/**
 * Mechanically detectable writing-standards violations in player-facing sources.
 * Does not prove full compliance; manual review remains required.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const targets = [
  path.join(root, "apps/web/src"),
  path.join(root, "packages/content/src"),
];

const skipDir = new Set(["node_modules", ".next", "dist", "coverage"]);
const exts = new Set([".ts", ".tsx", ".js", ".jsx", ".json", ".md"]);

/** Paths that may contain internal docs/comments; still scanned for em dashes in JSX strings. */
const bannedTermPatterns = [
  { re: /\bPhase\s*[0-9]+\b/g, label: "phase milestone wording" },
  { re: /\bMVP\b/g, label: "MVP terminology" },
  { re: /\bplaceholder\b/gi, label: "placeholder wording" },
  { re: /\bTODO\b/g, label: "TODO in player surface" },
  { re: /\bCanon geography\b/g, label: "canon geography label" },
  { re: /\bBoundaries are canonical\b/g, label: "canonical boundaries copy" },
  { re: /\bActions\s*\/\s*tick\b/gi, label: "actions/tick jargon" },
  { re: /\bPolling \(imperfect\)\b/g, label: "polling imperfect label" },
];

const emDash = /\u2014/g;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    if (skipDir.has(name)) continue;
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (exts.has(path.extname(name))) out.push(p);
  }
  return out;
}

/** Only flag banned terms inside likely player-facing string literals / JSX text. */
function extractPlayerishSnippets(source) {
  const snippets = [];
  const stringRe = /(["'`])((?:\\.|(?!\1)[^\\])*?)\1/g;
  let m;
  while ((m = stringRe.exec(source))) {
    snippets.push({ text: m[2], index: m.index });
  }
  const jsxTextRe = />([^<{]+)</g;
  while ((m = jsxTextRe.exec(source))) {
    const t = m[1].trim();
    if (t) snippets.push({ text: t, index: m.index });
  }
  return snippets;
}

const errors = [];
const files = targets.flatMap((t) => walk(t));

for (const file of files) {
  // Skip pure test files for banned-term noise; still check em dashes in non-test UI.
  const rel = path.relative(root, file).replace(/\\/g, "/");
  // Archived original ports and internal config comments are not player UI.
  if (/\.orig\.(ts|tsx|js|json)$/.test(rel)) continue;
  if (rel === "packages/content/src/world-config.ts" || rel === "packages/content/src/thresholds.ts") continue;

  const rawSource = fs.readFileSync(file, "utf8");
  // Strip React/HTML placeholder= attributes so the attribute name is not flagged.
  const source = rawSource.replace(/\bplaceholder\s*=\s*(["'])(?:\\.|(?!\1).)*\1/gi, "");
  const isTest = /\.(test|spec)\./.test(file) || /\/__tests__\//.test(rel);
  const isApiRoute = /\/api\//.test(rel);
  const isLibCommentHeavy = /\/lib\//.test(rel) && !/\.tsx$/.test(file);
  const isAdmin = /\/admin\//.test(rel) || /Admin[A-Z]/.test(path.basename(rel));

  // Em dashes in player components / pages / shipped content catalogues.
  if (
    !isTest &&
    (rel.startsWith("apps/web/src/app") ||
      rel.startsWith("apps/web/src/components") ||
      rel.startsWith("packages/content/src/legislature") ||
      rel.startsWith("packages/content/src/constitution") ||
      /packages\/content\/src\/[^/]+\.(ts|tsx|json)$/.test(rel))
  ) {
    emDash.lastIndex = 0;
    if (emDash.test(source)) {
      const lines = source.split(/\r?\n/);
      lines.forEach((line, i) => {
        emDash.lastIndex = 0;
        if (emDash.test(line)) {
          errors.push(`${rel}:${i + 1}: em dash (U+2014)`);
        }
      });
    }
  }

  if (isTest || isApiRoute || isLibCommentHeavy) continue;
  if (!rel.startsWith("apps/web/src/app") && !rel.startsWith("apps/web/src/components") && !rel.startsWith("packages/content/src")) {
    continue;
  }

  for (const sn of extractPlayerishSnippets(source)) {
    // Ignore HTML/React attribute names like placeholder="…".
    if (/^\s*placeholder\s*$/i.test(sn.text)) continue;
    for (const ban of bannedTermPatterns) {
      // Admin ops copy may mention cleanup of seed bills; still ban "placeholder" in player UI.
      if (isAdmin && ban.label === "placeholder wording") continue;
      ban.re.lastIndex = 0;
      if (ban.re.test(sn.text)) {
        errors.push(`${rel}: ${ban.label}: "${sn.text.slice(0, 80).replace(/\s+/g, " ")}"`);
      }
    }
  }
}

if (errors.length) {
  console.error(`Writing standards check FAILED (${errors.length} issue(s)):`);
  for (const e of errors.slice(0, 80)) console.error(`  ${e}`);
  if (errors.length > 80) console.error(`  … ${errors.length - 80} more`);
  process.exit(1);
}

console.log(`Writing standards check PASS (${files.length} files scanned)`);
