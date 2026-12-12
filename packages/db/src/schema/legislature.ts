import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { politicians } from "./politicians";
import { parties } from "./parties";
import { bills } from "./gameplay";

/**
 * Distinct legislative vote instances (passage, amendment, override, committee).
 * Override must not reuse original passage ballots.
 */
export const legislativeVotes = pgTable("legislative_votes", {
  id: uuid("id").primaryKey().defaultRandom(),
  billId: uuid("bill_id")
    .notNull()
    .references(() => bills.id, { onDelete: "cascade" }),
  purpose: text("purpose").notNull(), // passage | amendment | override | committee
  billVersion: integer("bill_version").notNull().default(1),
  thresholdKind: text("threshold_kind").notNull().default("absolute_majority"),
  status: text("status").notNull().default("scheduled"), // scheduled | open | resolved | cancelled
  opensAt: timestamp("opens_at", { withTimezone: true }).notNull(),
  closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
  yesCount: integer("yes_count").notNull().default(0),
  noCount: integer("no_count").notNull().default(0),
  abstainCount: integer("abstain_count").notNull().default(0),
  passed: boolean("passed"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  metadata: jsonb("metadata").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const legislativeBallots = pgTable(
  "legislative_ballots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    voteId: uuid("vote_id")
      .notNull()
      .references(() => legislativeVotes.id, { onDelete: "cascade" }),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    vote: text("vote").notNull(), // yes | no | abstain
    votedAt: timestamp("voted_at", { withTimezone: true }).notNull().defaultNow(),
    followedWhip: boolean("followed_whip"),
  },
  (t) => [uniqueIndex("leg_ballot_vote_pol_uidx").on(t.voteId, t.politicianId)],
);

export const billVersions = pgTable(
  "bill_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    billId: uuid("bill_id")
      .notNull()
      .references(() => bills.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    body: text("body"),
    provisions: jsonb("provisions").notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid("created_by").references(() => politicians.id, { onDelete: "set null" }),
    note: text("note"),
  },
  (t) => [uniqueIndex("bill_version_uidx").on(t.billId, t.version)],
);

export const billAmendments = pgTable("bill_amendments", {
  id: uuid("id").primaryKey().defaultRandom(),
  billId: uuid("bill_id")
    .notNull()
    .references(() => bills.id, { onDelete: "cascade" }),
  sponsorId: uuid("sponsor_id")
    .notNull()
    .references(() => politicians.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  bodyDelta: text("body_delta"),
  provisionsDelta: jsonb("provisions_delta").notNull().default([]),
  status: text("status").notNull().default("proposed"), // proposed | adopted | rejected | withdrawn
  voteId: uuid("vote_id").references(() => legislativeVotes.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

export const committees = pgTable("committees", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  shortName: text("short_name").notNull(),
  jurisdiction: text("jurisdiction").notNull().default("national"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const committeeMemberships = pgTable(
  "committee_memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    committeeId: uuid("committee_id")
      .notNull()
      .references(() => committees.id, { onDelete: "cascade" }),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"), // member | chair | ranking
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    leftAt: timestamp("left_at", { withTimezone: true }),
  },
  (t) => [index("committee_mem_pol_idx").on(t.politicianId)],
);

export const billReferrals = pgTable("bill_referrals", {
  id: uuid("id").primaryKey().defaultRandom(),
  billId: uuid("bill_id")
    .notNull()
    .references(() => bills.id, { onDelete: "cascade" }),
  committeeId: uuid("committee_id")
    .notNull()
    .references(() => committees.id, { onDelete: "cascade" }),
  referredAt: timestamp("referred_at", { withTimezone: true }).notNull().defaultNow(),
  reportedAt: timestamp("reported_at", { withTimezone: true }),
  report: text("report"),
  recommendation: text("recommendation"), // advance | amend | kill
});

export const billDebateMessages = pgTable(
  "bill_debate_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    billId: uuid("bill_id")
      .notNull()
      .references(() => bills.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    replyToId: uuid("reply_to_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [index("bill_debate_bill_idx").on(t.billId)],
);

export const whipInstructions = pgTable("whip_instructions", {
  id: uuid("id").primaryKey().defaultRandom(),
  voteId: uuid("vote_id")
    .notNull()
    .references(() => legislativeVotes.id, { onDelete: "cascade" }),
  partyId: uuid("party_id")
    .notNull()
    .references(() => parties.id, { onDelete: "cascade" }),
  issuedBy: uuid("issued_by")
    .notNull()
    .references(() => politicians.id, { onDelete: "cascade" }),
  recommendation: text("recommendation").notNull(), // yes | no | abstain | free
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Exactly-once policy effect ledger — enactment cannot double-apply. */
export const policyEffectLedger = pgTable(
  "policy_effect_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    billId: uuid("bill_id")
      .notNull()
      .references(() => bills.id, { onDelete: "cascade" }),
    billShortCode: text("bill_short_code").notNull(),
    lever: text("lever").notNull(),
    delta: text("delta").notNull(), // store as string for precision
    appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
  },
  (t) => [index("policy_ledger_bill_idx").on(t.billId)],
);

/** Validated policy levers — replace unrestricted free-text identifiers. */
export const POLICY_LEVERS = [
  "welfare_generosity",
  "tax_progressivity",
  "labor_protection",
  "housing_support",
  "climate_ambition",
  "policing_intensity",
  "immigration_openness",
  "defense_spending",
  "institutional_reform",
  "executive_authority",
] as const;

export type PolicyLeverId = (typeof POLICY_LEVERS)[number];
