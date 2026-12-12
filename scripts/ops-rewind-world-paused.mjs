#!/usr/bin/env node
/**
 * One-shot ops: rewind calendar to scenario start, clear placeholder NPC bills,
 * set world paused with registrationMode open. Preserves accounts/politicians.
 *
 *   DATABASE_URL=... node scripts/ops-rewind-world-paused.mjs
 */
import postgres from "postgres";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scenarioPath = path.join(root, "packages/content/terena/scenario_terena_2028.json");
let startDate = "2028-01-01";
try {
  const scenario = JSON.parse(fs.readFileSync(scenarioPath, "utf8"));
  startDate = scenario.date ?? scenario.start_date ?? scenario.startDate ?? startDate;
} catch {
  /* keep default */
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

const sql = postgres(url, { max: 1 });

const before = await sql`
  select game_date, tick_index, metadata from world_state limit 1
`;
const billsBefore = await sql`
  select count(*)::int as n from bills where title ilike 'NPC Legislative Priority%'
`;

if (!before[0]) {
  console.error("No world_state row");
  await sql.end();
  process.exit(1);
}

const meta = { ...(before[0].metadata ?? {}) };
meta.paused = true;
meta.pausedAt = new Date().toISOString();
meta.pauseReason = "Rewound to scenario start pending official unpause";
meta.officialStartedAt = null;
meta.nextTickDueAt = null;
meta.registrationMode = meta.registrationMode ?? "open";
meta.deadlineFreeze = {};
meta.worldInitialized = true;

await sql.begin(async (tx) => {
  await tx`
    update world_state
    set game_date = ${startDate},
        tick_index = 0,
        last_tick_at = null,
        metadata = ${sql.json(meta)}
  `;
  const deleted = await tx`
    delete from bills
    where title ilike 'NPC Legislative Priority%'
    returning id
  `;
  await tx`
    insert into audit_log (event_type, actor_account_id, target_entity, payload)
    values (
      'admin.world_rewound_paused',
      null,
      'world_state',
      ${sql.json({
        startDate,
        placeholderBillsRemoved: deleted.length,
        previousGameDate: before[0].game_date,
        previousTickIndex: before[0].tick_index,
      })}
    )
  `;
  console.log(
    JSON.stringify(
      {
        ok: true,
        startDate,
        previousGameDate: before[0].game_date,
        previousTickIndex: before[0].tick_index,
        placeholderBillsBefore: billsBefore[0]?.n ?? 0,
        placeholderBillsRemoved: deleted.length,
        paused: true,
        registrationMode: meta.registrationMode,
      },
      null,
      2,
    ),
  );
});

await sql.end();

