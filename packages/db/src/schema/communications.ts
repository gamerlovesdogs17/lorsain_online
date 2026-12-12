import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { politicians } from "./politicians";
import { parties } from "./parties";
import { coalitionAgreements } from "./executive";

export const COMMUNICATION_CHANNELS = ["ic", "ooc"] as const;
export type CommunicationChannel = (typeof COMMUNICATION_CHANNELS)[number];

/** Group / party / coalition / press conference threads. */
export const THREAD_KINDS = ["group", "party", "coalition", "press"] as const;
export type ThreadKind = (typeof THREAD_KINDS)[number];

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
    /** Public statements are in-character political speech. */
    channel: text("channel").notNull().default("ic"),
  },
  (t) => [index("statements_author_idx").on(t.authorPoliticianId)],
);

/** Press-conference replies on a public statement (no file attachments). */
export const statementReplies = pgTable(
  "statement_replies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    statementId: uuid("statement_id")
      .notNull()
      .references(() => politicalStatements.id, { onDelete: "cascade" }),
    authorPoliticianId: uuid("author_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    channel: text("channel").notNull().default("ic"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (t) => [index("statement_replies_statement_idx").on(t.statementId, t.createdAt)],
);

/** Group conversation (group / party / coalition / press). Max participants enforced in service. */
export const messageThreads = pgTable(
  "message_threads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull().$type<ThreadKind>(),
    title: text("title").notNull(),
    partyId: uuid("party_id").references(() => parties.id, { onDelete: "set null" }),
    coalitionAgreementId: uuid("coalition_agreement_id").references(() => coalitionAgreements.id, {
      onDelete: "set null",
    }),
    createdByPoliticianId: uuid("created_by_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    maxParticipants: integer("max_participants").notNull().default(20),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (t) => [
    index("message_threads_kind_idx").on(t.kind),
    index("message_threads_created_by_idx").on(t.createdByPoliticianId),
  ],
);

export const messageThreadParticipants = pgTable(
  "message_thread_participants",
  {
    threadId: uuid("thread_id")
      .notNull()
      .references(() => messageThreads.id, { onDelete: "cascade" }),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    leftAt: timestamp("left_at", { withTimezone: true }),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.threadId, t.politicianId], name: "message_thread_participants_pk" }),
    index("message_thread_participants_pol_idx").on(t.politicianId),
  ],
);

export const threadMessages = pgTable(
  "thread_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => messageThreads.id, { onDelete: "cascade" }),
    senderPoliticianId: uuid("sender_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    channel: text("channel").notNull().default("ic"),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (t) => [index("thread_messages_thread_sent_idx").on(t.threadId, t.sentAt)],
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
