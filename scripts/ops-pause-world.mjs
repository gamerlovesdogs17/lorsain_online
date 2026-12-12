#!/usr/bin/env node
/**
 * Safe ops: pause the current world without changing calendar, tick, or history.
 *
 *   DATABASE_URL=... node scripts/ops-pause-world.mjs
 *   DATABASE_URL=... REASON="maintenance" node scripts/ops-pause-world.mjs
 *
 * Does NOT rewind game_date or tick_index. Prefer this over ops:rewind-paused.
 */
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

const reason =
  (process.env.REASON ?? "Ops pause (calendar preserved)").trim() ||
  "Ops pause (calendar preserved)";

const sql = postgres(url, { max: 1 });

const before = await sql`
  select id, game_date, tick_index, metadata from world_state limit 1
`;

if (!before[0]) {
  console.error("No world_state row");
  await sql.end();
  process.exit(1);
}

const meta = { ...(before[0].metadata ?? {}) };
const alreadyPaused = meta.paused === true;
const now = Date.now();
const freeze = { ...(meta.deadlineFreeze && typeof meta.deadlineFreeze === "object" ? meta.deadlineFreeze : {}) };

if (!alreadyPaused) {
  if (typeof meta.nextTickDueAt === "string") {
    freeze["tick:next"] = Math.max(0, new Date(meta.nextTickDueAt).getTime() - now);
  }
  meta.paused = true;
  meta.pausedAt = new Date(now).toISOString();
  meta.pauseReason = reason;
  meta.deadlineFreeze = freeze;
}

await sql.begin(async (tx) => {
  if (!alreadyPaused) {
    await tx`
      update world_state
      set metadata = ${sql.json(meta)}
      where id = ${before[0].id}
    `;
  }
  await tx`
    insert into audit_log (event_type, actor_account_id, target_entity, target_id, payload)
    values (
      'admin.world_paused_ops',
      null,
      'world_state',
      ${before[0].id},
      ${sql.json({
        reason,
        alreadyPaused,
        gameDate: before[0].game_date,
        tickIndex: before[0].tick_index,
        freeze: alreadyPaused ? meta.deadlineFreeze ?? {} : freeze,
      })}
    )
  `;
});

console.log(
  JSON.stringify(
    {
      ok: true,
      alreadyPaused,
      paused: true,
      gameDate: before[0].game_date,
      tickIndex: before[0].tick_index,
      reason,
      calendarPreserved: true,
    },
    null,
    2,
  ),
);

await sql.end();
