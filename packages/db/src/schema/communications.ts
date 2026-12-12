import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { politicians } from "./politicians";
import { parties } from "./parties";

/** Blocks: blocker will not receive messages from blocked politician. */
export const politicianBlocks = pgTable(
  "politician_blocks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    blockerPoliticianId: uuid("blocker_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    blockedPoliticianId: uuid("blocked_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("blocks_pair_uidx").on(t.blockerPoliticianId, t.blockedPoliticianId),
  ],
);

/** Mutes: hide without blocking sends (asymmetric). */
export const politicianMutes = pgTable(
  "politician_mutes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    muterPoliticianId: uuid("muter_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    mutedPoliticianId: uuid("muted_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("mutes_pair_uidx").on(t.muterPoliticianId, t.mutedPoliticianId)],
);

/** Public / party political statements (no file attachments in MVP). */
export const politicalStatements = pgTable(
  "political_statements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    authorPoliticianId: uuid("author_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    partyId: uuid("party_id").references(() => parties.id, { onDelete: "set null" }),
    audience: text("audience").notNull().default("public"),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    moderationStatus: text("moderation_status").notNull().default("approved"),
  },
  (t) => [index("statements_author_idx").on(t.authorPoliticianId)],
);

/** Presence preferences — online status never forced public. */
export const politicianPresence = pgTable("politician_presence", {
  politicianId: uuid("politician_id")
    .primaryKey()
    .references(() => politicians.id, { onDelete: "cascade" }),
  showOnline: boolean("show_online").notNull().default(false),
  appearOffline: boolean("appear_offline").notNull().default(false),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Optional account-level safety ack (age-appropriate play reminders). */
export const accountSafetySettings = pgTable("account_safety_settings", {
  accountId: uuid("account_id")
    .primaryKey()
    .references(() => accounts.id, { onDelete: "cascade" }),
  communicationsAcknowledgedAt: timestamp("communications_acknowledged_at", {
    withTimezone: true,
  }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
