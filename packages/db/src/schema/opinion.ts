import { index, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { politicians } from "./politicians";

/** National or regional public issue salience (0–1). */
export const issueSalience = pgTable(
  "issue_salience",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    issueId: text("issue_id").notNull(),
    geographyLevel: text("geography_level").notNull().default("national"),
    geographyId: text("geography_id").notNull().default("TER"),
    value: numeric("value").notNull(),
    gameDate: text("game_date").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("issue_salience_geo_uidx").on(
      t.issueId,
      t.geographyLevel,
      t.geographyId,
      t.gameDate,
    ),
    index("issue_salience_issue_idx").on(t.issueId),
  ],
);

/** Politician public policy position on a canonical issue (−1 low pole … +1 high pole). */
export const politicianPolicyPositions = pgTable(
  "politician_policy_positions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    issueId: text("issue_id").notNull(),
    /** −1 aligns with issue.low; +1 with issue.high */
    position: numeric("position").notNull(),
    note: text("note"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("pol_policy_pos_uidx").on(t.politicianId, t.issueId),
    index("pol_policy_pos_issue_idx").on(t.issueId),
  ],
);

