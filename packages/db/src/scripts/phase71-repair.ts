/**
 * CLI: pnpm --filter @lorsain/db exec tsx src/scripts/phase71-repair.ts
 * Additive canon officeholder + statistics calibration repair (local QA by default).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isNull, sql } from "drizzle-orm";
import { createDb } from "../index";
import { cabinetAppointments } from "../schema";
import {
  ensureCanonicalExecutiveHolders,
  repairCanonicalCabinetAppointments,
} from "../services/canon-officeholders-repair";
import { ensureBaselineStatistics } from "../services/statistics-authoritative";

const QA_URL =
  process.env.QA_DATABASE_URL ??
  process.env.DATABASE_URL ??
  "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase62";

function assertLocal(url: string) {
  const u = new URL(url);
  if (!["127.0.0.1", "localhost", "::1"].includes(u.hostname)) {
    throw new Error(`Refusing non-local host ${u.hostname}`);
  }
}

async function main() {
  assertLocal(QA_URL);
  const db = createDb(QA_URL);
  const exec = await ensureCanonicalExecutiveHolders(db);
  const cabinet = await repairCanonicalCabinetAppointments(db);
  const stats = await ensureBaselineStatistics(db);
  const liveCabinet = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(cabinetAppointments)
    .where(isNull(cabinetAppointments.vacatedAt));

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

  const outDir = join(process.cwd(), "../../docs/qa/phase71");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "repair-results.json"), JSON.stringify(payload, null, 2));
  console.log(JSON.stringify(payload, null, 2));
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
