/**
 * Concurrent campaign mutation runner — imports the real web path:
 * apps/web/src/lib/elections.ts → runCampaignAction
 *
 * Invoked from apps/web cwd so `@/` path aliases resolve:
 *   pnpm exec tsx --tsconfig tsconfig.json scripts/load-campaign-runner.ts
 *
 * Expects env: DATABASE_URL, LOAD_PLAN_PATH, LOAD_RESULT_PATH
 */
import { readFileSync, writeFileSync } from "node:fs";
import { runCampaignAction } from "@/lib/elections";
import type { CampaignActionType } from "@lorsain/sim-core";

type PlanItem = {
  electionId: string;
  politicianId: string;
  action: CampaignActionType;
  idempotencyKey: string;
  expect: "success" | "limit" | "duplicate";
};

type Plan = {
  electionId: string;
  items: PlanItem[];
};

type Outcome = {
  i: number;
  ok: boolean;
  duplicate?: boolean;
  error?: string;
  ms: number;
  expect: PlanItem["expect"];
  politicianId: string;
};

async function one(item: PlanItem, i: number): Promise<Outcome> {
  const t0 = performance.now();
  try {
    const result = await runCampaignAction({
      electionId: item.electionId,
      politicianId: item.politicianId,
      action: item.action,
      idempotencyKey: item.idempotencyKey,
    });
    const ms = performance.now() - t0;
    if (!result.ok) {
      return {
        i,
        ok: false,
        error: result.error,
        ms,
        expect: item.expect,
        politicianId: item.politicianId,
      };
    }
    return {
      i,
      ok: true,
      duplicate: Boolean(result.duplicate),
      ms,
      expect: item.expect,
      politicianId: item.politicianId,
    };
  } catch (err) {
    return {
      i,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      ms: performance.now() - t0,
      expect: item.expect,
      politicianId: item.politicianId,
    };
  }
}

async function main() {
  const planPath = process.env.LOAD_PLAN_PATH;
  const outPath = process.env.LOAD_RESULT_PATH;
  if (!planPath || !outPath) {
    console.error("LOAD_PLAN_PATH and LOAD_RESULT_PATH required");
    process.exit(1);
  }

  const plan = JSON.parse(readFileSync(planPath, "utf8")) as Plan;

  // Bound in-flight concurrency to avoid deadlocking the shared postgres.js pool
  // (createDb default max is small). 500 requests are still issued; up to IN_FLIGHT
  // mutate concurrently against the real runCampaignAction path.
  const IN_FLIGHT = Math.max(8, Number(process.env.LOAD_IN_FLIGHT ?? 48));
  const tBatch = performance.now();
  const outcomes: Outcome[] = new Array(plan.items.length);
  let cursor = 0;
  async function worker() {
    while (true) {
      const i = cursor++;
      if (i >= plan.items.length) return;
      outcomes[i] = await one(plan.items[i]!, i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(IN_FLIGHT, plan.items.length) }, () => worker()));
  const wallMs = performance.now() - tBatch;

  const latencies = outcomes.map((o) => o.ms).sort((a, b) => a - b);
  const percentile = (p: number) => {
    if (!latencies.length) return 0;
    const idx = Math.min(latencies.length - 1, Math.ceil((p / 100) * latencies.length) - 1);
    return latencies[idx]!;
  };

  const success = outcomes.filter((o) => o.ok && !o.duplicate);
  const duplicates = outcomes.filter((o) => o.ok && o.duplicate);
  const limitRej = outcomes.filter(
    (o) => !o.ok && (o.error?.includes("No actions") || o.error?.includes("no_actions")),
  );
  const otherErr = outcomes.filter(
    (o) => !o.ok && !(o.error?.includes("No actions") || o.error?.includes("no_actions")),
  );

  const result = {
    total: outcomes.length,
    wallMs,
    successCount: success.length,
    duplicateCount: duplicates.length,
    resourceLimitCount: limitRej.length,
    unexpectedErrorCount: otherErr.length,
    unexpectedErrors: otherErr.slice(0, 20).map((o) => ({ i: o.i, error: o.error })),
    latencyMs: {
      min: latencies[0] ?? 0,
      median: percentile(50),
      p95: percentile(95),
      max: latencies[latencies.length - 1] ?? 0,
    },
    outcomes,
  };

  writeFileSync(outPath, JSON.stringify(result, null, 2), "utf8");
  console.log(
    JSON.stringify(
      {
        total: result.total,
        successCount: result.successCount,
        duplicateCount: result.duplicateCount,
        resourceLimitCount: result.resourceLimitCount,
        unexpectedErrorCount: result.unexpectedErrorCount,
        latencyMs: result.latencyMs,
        wallMs: result.wallMs,
      },
      null,
      2,
    ),
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
