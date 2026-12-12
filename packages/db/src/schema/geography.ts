import { boolean, integer, jsonb, numeric, pgTable, text, uuid } from "drizzle-orm/pg-core";

export const provinces = pgTable("provinces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  population: integer("population").notNull(),
  populationShare: numeric("population_share", { precision: 12, scale: 10 }),
  svgPathId: text("svg_path_id").notNull(),
});

export const constituencies = pgTable("constituencies", {
  id: text("id").primaryKey(),
  districtNumber: integer("district_number").notNull(),
  population: integer("population").notNull(),
  seats: integer("seats").notNull(),
  pluralityProvinceId: text("plurality_province_id").notNull().references(() => provinces.id),
  crossesProvinceBoundaries: boolean("crosses_province_boundaries").notNull().default(false),
  svgPathId: text("svg_path_id").notNull(),
  provinceShares: jsonb("province_shares").notNull().default([]),
});

export const worldState = pgTable("world_state", {
  id: uuid("id").primaryKey().defaultRandom(),
  gameDate: text("game_date").notNull(),
  realEpochStartedAt: text("real_epoch_started_at").notNull(),
  lastTickAt: text("last_tick_at"),
  tickIndex: integer("tick_index").notNull().default(0),
  scenarioId: text("scenario_id").notNull().default("terena_2028"),
  metadata: jsonb("metadata").notNull().default({}),
});