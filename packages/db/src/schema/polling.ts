import {
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { elections } from "./gameplay";

/** Persisted public poll publications (never exact hidden electorate). */
export const publishedPolls = pgTable(
  "published_polls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pollsterId: text("pollster_id").notNull(),
    pollsterName: text("pollster_name").notNull(),
    scope: text("scope").notNull().default("national"),
    geographyId: text("geography_id").notNull().default("TER"),
    electionId: uuid("election_id").references(() => elections.id, { onDelete: "set null" }),
    fieldworkStart: text("fieldwork_start").notNull(),
    fieldworkEnd: text("fieldwork_end").notNull(),
    sampleSize: integer("sample_size").notNull(),
    method: text("method").notNull().default("likely_voter"),
    /** Party or candidate share points, public only */
    results: jsonb("results").notNull().default({}),
    undecidedPct: numeric("undecided_pct").notNull().default("0"),
    gameDate: text("game_date").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("published_polls_date_idx").on(t.gameDate),
    index("published_polls_pollster_idx").on(t.pollsterId),
    index("published_polls_election_idx").on(t.electionId),
    uniqueIndex("published_polls_pollster_date_uidx").on(t.pollsterId, t.gameDate),
  ],
);

/** Party platform positions on canonical issues. */
export const partyPlatformPositions = pgTable(
  "party_platform_positions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    partyId: uuid("party_id").notNull(),
    issueId: text("issue_id").notNull(),
    position: numeric("position").notNull(),
    summary: text("summary"),
    updatedByPoliticianId: uuid("updated_by_politician_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("party_platform_party_issue_uidx").on(t.partyId, t.issueId),
    index("party_platform_party_idx").on(t.partyId),
  ],
);

/**
 * Official caucus/faction platform positions.
 * Organizational/informational in Phase 6.1 — does not feed electorate rebuild.
 */
export const factionPlatformPositions = pgTable(
  "faction_platform_positions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    factionId: uuid("faction_id").notNull(),
    issueId: text("issue_id").notNull(),
    position: numeric("position").notNull(),
    summary: text("summary"),
    updatedByPoliticianId: uuid("updated_by_politician_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("faction_platform_faction_issue_uidx").on(t.factionId, t.issueId),
    index("faction_platform_faction_idx").on(t.factionId),
  ],
);
