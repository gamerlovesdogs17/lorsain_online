import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { politicians } from "./politicians";
import { worldState } from "./geography";

/** Per-tick action allowance — replenished when the simulation tick advances. */
export const politicianActionAllowances = pgTable(
  "politician_action_allowances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    tickIndex: integer("tick_index").notNull(),
    granted: integer("granted").notNull(),
    spent: integer("spent").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("action_allowance_pol_tick_uidx").on(t.politicianId, t.tickIndex),
    index("action_allowance_tick_idx").on(t.tickIndex),
  ],
);

/** Append-only log of spent political actions (campaign etc.). */
export const politicalActions = pgTable(
  "political_actions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    tickIndex: integer("tick_index").notNull(),
    type: text("type").notNull(),
    cost: integer("cost").notNull().default(1),
    targetType: text("target_type"),
    targetId: text("target_id"),
    payload: text("payload"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("political_actions_pol_idx").on(t.politicianId)],
);

/** Optional FK helper type reference — world_state tick is source of truth. */
export type WorldTickRef = typeof worldState.$inferSelect.tickIndex;
