/**
 * Phase 7.1 — additive canon repairs + stats calibration against isolated QA DB only.
 */
import path from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isNull, sql } from "drizzle-orm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const QA_URL =
  process.env.QA_DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase62";

function assertLocal(url) {
  const u = new URL(url);
  if (!["127.0.0.1", "localhost", "::1"].includes(u.hostname)) {
    throw new Error(`Refusing non-local host ${u.hostname}`);
  }
}
assertLocal(QA_URL);

function href(rel) {
  return pathToFileURL(path.join(root, rel)).href;
}

const { createDb } = await import(href("packages/db/src/index.ts"));
const { cabinetAppointments } = await import(href("packages/db/src/schema/index.ts"));
const { ensureCanonicalExecutiveHolders, repairCanonicalCabinetAppointments } = await import(
  href("packages/db/src/services/canon-officeholders-repair.ts")
);
const { ensureBaselineStatistics } = await import(
  href("packages/db/src/services/statistics-authoritative.ts")
);

const db = createDb(QA_URL);
const exec = await ensureCanonicalExecutiveHolders(db);
const cabinet = await repairCanonicalCabinetAppointments(db);
const stats = await ensureBaselineStatistics(db);
const liveCabinet = await db
  .select({ n: sql`count(*)::int` })
  .from(cabinetAppointments)
  .where(isNull(cabinetAppointments.vacatedAt));

const outDir = path.join(root, "docs", "qa", "phase71");
mkdirSync(outDir, { recursive: true });
const payload = {
  database: QA_URL.replace(/:[^:@/]+@/, ":***@"),
  exec,
  cabinet: {
    appointed: cabinet.appointed,
    skippedLive: cabinet.skippedLive,
    missingPolitician: cabinet.missingPolitician,
    liveCount: Number(liveCabinet[0]?.n ?? 0),
  },
  stats,
  auditSample: cabinet.rows.slice(0, 16),
};
writeFileSync(path.join(outDir, "repair-results.json"), JSON.stringify(payload, null, 2));
console.log(JSON.stringify(payload, null, 2));
