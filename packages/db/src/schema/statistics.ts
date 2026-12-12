import { index, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/**
 * Monthly (or scheduled) statistical observations.
 * Exactly one row per (indicator, geography, gameDate, tickIndex).
 */
export const statisticObservations = pgTable(
  "statistic_observations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    indicator: text("indicator").notNull(),
    label: text("label").notNull(),
    unit: text("unit").notNull().default("index"),
    geographyLevel: text("geography_level").notNull().default("national"),
    geographyId: text("geography_id").notNull().default("TER"),
    gameDate: text("game_date").notNull(),
    tickIndex: numeric("tick_index").notNull(),
    value: numeric("value").notNull(),
    source: text("source").notNull().default("simulation"),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("stat_obs_unique_tick").on(
      t.indicator,
      t.geographyLevel,
      t.geographyId,
      t.gameDate,
      t.tickIndex,
    ),
    index("stat_obs_indicator_idx").on(t.indicator),
    index("stat_obs_date_idx").on(t.gameDate),
    index("stat_obs_tick_idx").on(t.tickIndex),
  ],
);
