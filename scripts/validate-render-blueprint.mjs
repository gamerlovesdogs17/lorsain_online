#!/usr/bin/env node
/**
 * Local Blueprint validation (no Render API / no resource creation).
 * Checks required fields against current Blueprint expectations (2026).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const yamlPath = path.join(root, "render.yaml");
const text = fs.readFileSync(yamlPath, "utf8");

const errors = [];
const warnings = [];

function mustInclude(re, msg) {
  if (!re.test(text)) errors.push(msg);
}

mustInclude(/name:\s*lorsain-web/, "web service lorsain-web missing");
mustInclude(/name:\s*lorsain-worker/, "worker lorsain-worker missing");
mustInclude(/name:\s*lorsain-db/, "database lorsain-db missing");
mustInclude(/plan:\s*0\.5c-512mb/, "expected 0.5c-512mb compute plan");
mustInclude(/plan:\s*0\.1c-256mb/, "expected 0.1c-256mb postgres plan");
mustInclude(/diskSizeGB:\s*1/, "postgres diskSizeGB: 1 required (avoid 15GB default)");
mustInclude(/storageAutoscalingEnabled:\s*false/, "storageAutoscalingEnabled: false required");
mustInclude(/region:\s*ohio/, "prefer single region ohio");
mustInclude(/autoDeployTrigger:\s*off/, "autoDeployTrigger must be off");
mustInclude(/healthCheckPath:\s*\/api\/health/, "healthCheckPath required");
mustInclude(/preDeployCommand:[\s\S]*db-migrate/, "web preDeploy migrations required");
mustInclude(/preDeployCommand:[\s\S]*prod:init/, "web preDeploy must run pnpm prod:init (not db:seed)");
mustInclude(/--prod=false/, "pnpm install must use --prod=false under NODE_ENV=production");
mustInclude(/--reporter=append-only/, "web build should use pnpm append-only reporter for Render logs");
mustInclude(/NODE_VERSION[\s\S]*22\.14\.0/, "NODE_VERSION 22.14.0 required");
mustInclude(/OWNER_BOOTSTRAP_SECRET/, "OWNER_BOOTSTRAP_SECRET env (sync: false) required");
mustInclude(/ADMIN_PATH/, "ADMIN_PATH env (sync: false) required");
mustInclude(/ipAllowList:\s*\[\]/, "postgres public access should be disabled (empty allow list)");
mustInclude(/mountPath:\s*\/var\/data\/portraits/, "portrait disk mount required");
mustInclude(/PORTRAIT_STORAGE_ROOT/, "PORTRAIT_STORAGE_ROOT env required");
mustInclude(/sizeGB:\s*1/, "portrait disk sizeGB: 1 required");

if (/db:seed/.test(text)) {
  errors.push("Blueprint must not run db:seed (QA fixtures)");
}
if (/type:\s*keyvalue|type:\s*redis/i.test(text)) {
  errors.push("Redis/Key Value must not be provisioned");
}
if (/type:\s*cron/i.test(text) && /type:\s*worker/i.test(text)) {
  errors.push("Do not provision both Cron and continuous worker");
}
if (/autoDeploy:\s*true/i.test(text)) {
  warnings.push("deprecated autoDeploy:true found; prefer autoDeployTrigger: off");
}

const out = {
  file: "render.yaml",
  validatedAt: new Date().toISOString(),
  tool: "scripts/validate-render-blueprint.mjs (local static — Render CLI unavailable)",
  errors,
  warnings,
  ok: errors.length === 0,
};
const outPath = path.join(root, "docs/qa/phase5a/blueprint-validation.json");
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(out.ok ? 0 : 1);
