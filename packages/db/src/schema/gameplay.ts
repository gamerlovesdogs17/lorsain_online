import {
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { politicians } from "./politicians";
import { parties } from "./parties";
import { constituencies } from "./geography";

export const offices = pgTable("offices", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  officeType: text("office_type").notNull(),
  districtCode: text("district_code"),
  jurisdiction: text("jurisdiction").notNull(),
  termLengthMonths: integer("term_length_months"),
  isElected: boolean("is_elected").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const officeHolders = pgTable("office_holders", {
  id: uuid("id").primaryKey().defaultRandom(),
  politicianId: uuid("politician_id").notNull().references(() => politicians.id, { onDelete: "cascade" }),
  officeId: uuid("office_id").notNull().references(() => offices.id, { onDelete: "cascade" }),
  assumedAt: timestamp("assumed_at", { withTimezone: true }).notNull(),
  vacatedAt: timestamp("vacated_at", { withTimezone: true }),
  assumptionReason: text("assumption_reason").notNull().default("election"),
});

export const elections = pgTable("elections", {
  id: uuid("id").primaryKey().defaultRandom(),
  officeId: uuid("office_id").references(() => offices.id),
  electionType: text("election_type").notNull(),
  constituencyId: text("constituency_id").references(() => constituencies.id),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  status: text("status").notNull().default("upcoming"),
  simSeed: integer("sim_seed"),
  resultSummary: jsonb("result_summary"),
  /** Lease for counting claim — stale counting rows may be reclaimed after expiry. */
  countingClaimedAt: timestamp("counting_claimed_at", { withTimezone: true }),
  countingClaimedBy: text("counting_claimed_by"),
  countingLeaseUntil: timestamp("counting_lease_until", { withTimezone: true }),
});

export const candidacies = pgTable("candidacies", {
  id: uuid("id").primaryKey().defaultRandom(),
  electionId: uuid("election_id").notNull().references(() => elections.id, { onDelete: "cascade" }),
  politicianId: uuid("politician_id").notNull().references(() => politicians.id, { onDelete: "cascade" }),
  partyId: uuid("party_id").references(() => parties.id, { onDelete: "set null" }),
  declaredAt: timestamp("declared_at", { withTimezone: true }).notNull().defaultNow(),
  withdrewAt: timestamp("withdrew_at", { withTimezone: true }),
  voteShare: numeric("vote_share", { precision: 5, scale: 2 }),
  votesReceived: integer("votes_received"),
  finishedPlace: smallint("finished_place"),
});

/**
 * Legislative bill. Narrative text (body) is political expression only.
 * Structured policy levers live in `provisions` and are the only mechanical effects.
 */
export const bills = pgTable("bills", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  shortCode: text("short_code").notNull().unique(),
  summary: text("summary"),
  body: text("body"),
  introducedBy: uuid("introduced_by").notNull().references(() => politicians.id),
  jurisdiction: text("jurisdiction").notNull().default("national"),
  status: text("status").notNull().default("introduced"),
  /** Structured policy provisions — never inferred from free text. */
  provisions: jsonb("provisions").notNull().default([]),
  voteOpensAt: timestamp("vote_opens_at", { withTimezone: true }),
  voteClosesAt: timestamp("vote_closes_at", { withTimezone: true }),
  threshold: text("threshold").notNull().default("simple_majority"),
  yesCount: integer("yes_count").notNull().default(0),
  noCount: integer("no_count").notNull().default(0),
  abstainCount: integer("abstain_count").notNull().default(0),
  presidentialDecision: text("presidential_decision"),
  presidentialNote: text("presidential_note"),
  introducedAt: timestamp("introduced_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  metadata: jsonb("metadata").notNull().default({}),
});

export const billVotes = pgTable(
  "bill_votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    billId: uuid("bill_id").notNull().references(() => bills.id, { onDelete: "cascade" }),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    vote: text("vote").notNull(), // yes | no | abstain
    votedAt: timestamp("voted_at", { withTimezone: true }).notNull().defaultNow(),
    round: smallint("round").notNull().default(1),
  },
  (t) => [uniqueIndex("bill_vote_round_uidx").on(t.billId, t.politicianId, t.round)],
);

export const portraitVariants = pgTable("portrait_variants", {
  id: uuid("id").primaryKey().defaultRandom(),
  politicianId: uuid("politician_id").notNull().references(() => politicians.id, { onDelete: "cascade" }),
  variant: text("variant").notNull(),
  storageKey: text("storage_key").notNull().unique(),
  contentType: text("content_type").notNull().default("image/webp"),
  widthPx: integer("width_px").notNull(),
  heightPx: integer("height_px").notNull(),
  fileSizeBytes: integer("file_size_bytes").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  uploadedBy: uuid("uploaded_by").references(() => accounts.id, { onDelete: "set null" }),
  moderationStatus: text("moderation_status").notNull().default("pending"),
  moderationNote: text("moderation_note"),
  isActive: boolean("is_active").notNull().default(false),
});

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    senderId: uuid("sender_id").notNull().references(() => politicians.id, { onDelete: "cascade" }),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    subject: text("subject"),
    body: text("body").notNull(),
    /** ic = in-character political; ooc = out-of-character coordination */
    channel: text("channel").notNull().default("ic"),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
    deletedBySender: boolean("deleted_by_sender").notNull().default(false),
    deletedByRecipient: boolean("deleted_by_recipient").notNull().default(false),
    isReported: boolean("is_reported").notNull().default(false),
    /** Moderator content removal; UI shows [removed] while the row remains. */
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (t) => [
    index("messages_recipient_idx").on(t.recipientId),
    index("messages_sender_idx").on(t.senderId),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  },
  (t) => [index("notifications_account_created_idx").on(t.accountId, t.createdAt)],
);

export const simCommands = pgTable("sim_commands", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "set null" }),
  politicianId: uuid("politician_id").references(() => politicians.id, { onDelete: "set null" }),
  type: text("type").notNull(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  payload: jsonb("payload").notNull().default({}),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Set when status → processing; stale recovery uses this, not createdAt. */
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  errorMessage: text("error_message"),
  result: jsonb("result"),
});

export const auditLog = pgTable("audit_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  eventType: text("event_type").notNull(),
  actorAccountId: uuid("actor_account_id").references(() => accounts.id, { onDelete: "set null" }),
  targetEntity: text("target_entity"),
  targetId: uuid("target_id"),
  payload: jsonb("payload").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});