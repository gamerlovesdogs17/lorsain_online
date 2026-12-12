#!/usr/bin/env node
/**
 * Mechanically detectable writing-standards violations in player-facing sources.
 * Does not prove full compliance; manual review remains required.
 *
 * Scans: web UI, API routes, sim-worker, db player-visible strings, content.
 * Does NOT strip placeholder= attributes (those values are player-visible).
 * Skips `.orig` archives.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const targets = [
  path.join(root, "apps/web/src"),
  path.join(root, "apps/sim-worker/src"),
  path.join(root, "packages/content/src"),
  path.join(root, "packages/db/src/services"),
];

const skipDir = new Set(["node_modules", ".next", "dist", "coverage"]);
const exts = new Set([".ts", ".tsx", ".js", ".jsx", ".json", ".md"]);

const bannedTermPatterns = [
  { re: /\bPhase\s*[0-9]+\b/g, label: "phase milestone wording" },
  { re: /\bMVP\b/g, label: "MVP terminology" },
  { re: /\bplaceholder\b/gi, label: "placeholder wording" },
  { re: /\bTODO\b/g, label: "TODO in player surface" },
  { re: /\bCanon geography\b/g, label: "canon geography label" },
  { re: /\bBoundaries are canonical\b/g, label: "canonical boundaries copy" },
  { re: /\bActions\s*\/\s*tick\b/gi, label: "actions/tick jargon" },
  { re: /\bPolling \(imperfect\)\b/g, label: "polling imperfect label" },
  { re: /\bNPC Legislative Priority\b/g, label: "NPC bill title template remnant" },
  { re: /\bpercent_yoy\b/g, label: "internal percent_yoy unit" },
  { re: /\bper_100k\b/g, label: "internal per_100k unit" },
  { re: /\bbillion_currency\b/g, label: "internal billion_currency unit" },
  { re: /\bthousands_per_year\b/g, label: "internal thousands_per_year unit" },
  { re: /\bper_thousand\b/g, label: "internal per_thousand unit" },
  { re: /\bsimulated observations\b/gi, label: "developer simulation wording" },
  { re: /\beconomic simulation\b/gi, label: "developer simulation wording" },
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

/** Player-facing string literals, JSX text, and placeholder= attribute values. */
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
  const phRe = /\bplaceholder\s*=\s*(["'])((?:\\.|(?!\1)[^\\])*?)\1/gi;
  while ((m = phRe.exec(source))) {
    snippets.push({ text: m[2], index: m.index, kind: "placeholder_attr" });
  }
  return snippets;
}

function isPlayerSurface(rel) {
  if (rel.startsWith("apps/web/src/app")) return true;
  if (rel.startsWith("apps/web/src/components")) return true;
  if (rel.startsWith("packages/content/src")) return true;
  if (rel.startsWith("apps/sim-worker/src")) return true;
  if (rel.startsWith("packages/db/src/services")) return true;
  return false;
}

const errors = [];
const files = targets.flatMap((t) => walk(t));

for (const file of files) {
  const rel = path.relative(root, file).replace(/\\/g, "/");
  if (/\.orig\.(ts|tsx|js|json)$/.test(rel)) continue;
  if (rel === "packages/content/src/world-config.ts" || rel === "packages/content/src/thresholds.ts") {
    continue;
  }
  // Skip internal check scripts' own patterns living only in comments of this gate.
  if (rel.endsWith("check-writing-standards.mjs")) continue;

  const source = fs.readFileSync(file, "utf8");
  const isTest = /\.(test|spec)\./.test(file) || /\/__tests__\//.test(rel);
  const isAdmin = /\/admin\//.test(rel) || /Admin[A-Z]/.test(path.basename(rel));
  const isWorkerLog = rel.startsWith("apps/sim-worker/");
  const isDbService = rel.startsWith("packages/db/src/services/");

  // Em dashes on UI + shipped content catalogues.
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

  if (isTest) continue;
  if (!isPlayerSurface(rel)) continue;

  // Worker/db: only scan string literals that look user-facing (errors, titles, notifications).
  const snippets = extractPlayerishSnippets(source);
  for (const sn of snippets) {
    if (isWorkerLog || isDbService) {
      const looksPlayer =
        sn.kind === "placeholder_attr" ||
        /error|title|summary|message|label|notification|bill|propose|cannot|must |only |sign in|unavailable/i.test(
          sn.text,
        ) ||
        sn.text.length > 24;
      if (!looksPlayer) continue;
      // Allow console/log prefixes and SQL-ish internals.
      if (/^\[sim-worker\]|^select |^update |^insert |drizzle|postgres/i.test(sn.text)) continue;
    }

    for (const ban of bannedTermPatterns) {
      if (isAdmin && ban.label === "placeholder wording") continue;
      // Ops/admin services may discuss cleanup of seed bills.
      if (
        isDbService &&
        /npc-bill-cleanup|world-timing-authoritative|admin-authoritative/.test(rel) &&
        ban.label === "placeholder wording"
      ) {
        continue;
      }
      ban.re.lastIndex = 0;
      if (ban.re.test(sn.text)) {
        errors.push(`${rel}: ${ban.label}: "${sn.text.slice(0, 80).replace(/\s+/g, " ")}"`);
      }
    }
  }
}

if (errors.length) {
  console.error(`Writing standards check FAILED (${errors.length} issue(s)):`);
  for (const e of errors.slice(0, 80)) console.error(" -", e);
  if (errors.length > 80) console.error(` … and ${errors.length - 80} more`);
  process.exit(1);
}

console.log(`Writing standards check OK (${files.length} files scanned).`);
