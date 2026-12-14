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
import { politicians } from "./politicians";

/** Compact NPC political identity — seeded once, stable across worker restarts. */
export const npcAgentProfiles = pgTable(
  "npc_agent_profiles",
  {
    politicianId: uuid("politician_id")
      .primaryKey()
      .references(() => politicians.id, { onDelete: "cascade" }),
    ideology: jsonb("ideology").notNull().default({}),
    traits: jsonb("traits").notNull().default({}),
    issuePriorities: jsonb("issue_priorities").notNull().default({}),
    ambition: numeric("ambition").notNull().default("0.5"),
    partyLoyalty: numeric("party_loyalty").notNull().default("0.5"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const npcAgentGoals = pgTable(
  "npc_agent_goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    goalType: text("goal_type").notNull(),
    status: text("status").notNull().default("active"),
    horizon: text("horizon").notNull().default("medium"),
    targetRef: text("target_ref"),
    priority: numeric("priority").notNull().default("0.5"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("npc_goals_pol_idx").on(t.politicianId),
    index("npc_goals_status_idx").on(t.status),
  ],
);

/** Sparse pairwise relationships — only when interaction exists. */
export const npcAgentRelationships = pgTable(
  "npc_agent_relationships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromPoliticianId: uuid("from_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    toPoliticianId: uuid("to_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    affinity: numeric("affinity").notNull().default("0"),
    trust: numeric("trust").notNull().default("0"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("npc_rel_pair_uidx").on(t.fromPoliticianId, t.toPoliticianId),
    index("npc_rel_from_idx").on(t.fromPoliticianId),
  ],
);

/** Bounded political memories (keep newest N per NPC in service layer). */
export const npcAgentMemories = pgTable(
  "npc_agent_memories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    otherPoliticianId: uuid("other_politician_id").references(() => politicians.id, {
      onDelete: "set null",
    }),
    summary: text("summary").notNull(),
    valence: numeric("valence").notNull().default("0"),
    durability: text("durability").notNull().default("normal"),
    gameDate: text("game_date").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("npc_mem_pol_idx").on(t.politicianId)],
);

export const npcAgentDecisionLog = pgTable(
  "npc_agent_decision_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    decisionType: text("decision_type").notNull(),
    subjectRef: text("subject_ref"),
    choice: text("choice").notNull(),
    gameDate: text("game_date").notNull(),
    tickIndex: integer("tick_index").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("npc_decision_pol_idx").on(t.politicianId)],
);

/**
 * Claim-before-act watermarks for per-tick NPC decision kinds.
 * Compare-and-set on lastCompletedCycle prevents double-fire after restarts.
 */
export const npcDecisionWatermarks = pgTable(
  "npc_decision_watermarks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    lastCompletedCycle: integer("last_completed_cycle").notNull().default(-1),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("npc_decision_wm_uidx").on(t.politicianId, t.kind)],
);
