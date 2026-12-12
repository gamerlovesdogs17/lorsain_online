/**
 * Phase 3 — Presidential executive, cabinet, coalitions, censure, Court.
 * No Prime Minister. No government-wide parliamentary confidence motions.
 */
import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { politicians } from "./politicians";
import { elections } from "./gameplay";

/** Canonical ministerial portfolio definitions. */
export const ministerialPortfolios = pgTable("ministerial_portfolios", {
  id: text("id").primaryKey(), // e.g. finance, interior, foreign_affairs
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  description: text("description"),
  /** Levers this portfolio may adjust (subset of POLICY_LEVERS). */
  levers: jsonb("levers").$type<string[]>().notNull().default([]),
});

export const cabinetAppointments = pgTable(
  "cabinet_appointments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    portfolioId: text("portfolio_id")
      .notNull()
      .references(() => ministerialPortfolios.id),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id),
    appointedBy: uuid("appointed_by")
      .notNull()
      .references(() => politicians.id),
    assumedAt: timestamp("assumed_at", { withTimezone: true }).notNull().defaultNow(),
    vacatedAt: timestamp("vacated_at", { withTimezone: true }),
    vacationReason: text("vacation_reason"), // dismissal | resignation | censure | succession | election
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("cabinet_portfolio_live_idx").on(t.portfolioId, t.vacatedAt),
    index("cabinet_politician_idx").on(t.politicianId),
  ],
);

/** Legislative cooperation agreements (not investiture of the executive). */
export const coalitionAgreements = pgTable(
  "coalition_agreements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    status: text("status").notNull().default("draft"), // draft | proposed | ratified | lapsed | terminated
    proposedBy: uuid("proposed_by").references(() => politicians.id),
    body: text("body"),
    commitments: jsonb("commitments").$type<Array<{ lever: string; note?: string }>>().notNull().default([]),
    partyIds: jsonb("party_ids").$type<string[]>().notNull().default([]),
    ratifiedAt: timestamp("ratified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("coalition_status_idx").on(t.status)],
);

/** Individual ministerial censure — not a government-wide confidence vote. */
export const ministerialCensureMotions = pgTable(
  "ministerial_censure_motions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    targetPoliticianId: uuid("target_politician_id")
      .notNull()
      .references(() => politicians.id),
    portfolioId: text("portfolio_id").references(() => ministerialPortfolios.id),
    tabledBy: uuid("tabled_by")
      .notNull()
      .references(() => politicians.id),
    status: text("status").notNull().default("tabled"), // tabled | voting | passed | failed | withdrawn
    rationale: text("rationale"),
    opensAt: timestamp("opens_at", { withTimezone: true }),
    closesAt: timestamp("closes_at", { withTimezone: true }),
    yesCount: integer("yes_count").notNull().default(0),
    noCount: integer("no_count").notNull().default(0),
    abstainCount: integer("abstain_count").notNull().default(0),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("censure_status_idx").on(t.status)],
);

export const courtNominations = pgTable(
  "court_nominations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nomineeId: uuid("nominee_id")
      .notNull()
      .references(() => politicians.id),
    nominatedBy: uuid("nominated_by")
      .notNull()
      .references(() => politicians.id),
    seatLabel: text("seat_label").notNull().default("Constitutional Court"),
    status: text("status").notNull().default("nominated"), // nominated | confirmed | rejected | withdrawn
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("court_nom_status_idx").on(t.status)],
);

/** Presidential term record for limits, assumption, succession. */
export const presidentialTerms = pgTable(
  "presidential_terms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id),
    electionId: uuid("election_id").references(() => elections.id),
    termIndex: integer("term_index").notNull().default(1),
    electedAt: timestamp("elected_at", { withTimezone: true }),
    assumedAt: timestamp("assumed_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    endReason: text("end_reason"), // term_end | resignation | succession | defeat
    actingFor: uuid("acting_for").references(() => politicians.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("pres_term_politician_idx").on(t.politicianId),
    uniqueIndex("pres_term_election_uidx").on(t.electionId),
  ],
);

export const governmentProgrammeItems = pgTable(
  "government_programme_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    status: text("status").notNull().default("planned"), // planned | introduced | enacted | abandoned
    billId: uuid("bill_id"),
    sortOrder: integer("sort_order").notNull().default(0),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("gov_prog_status_idx").on(t.status)],
);

/** Invite-only registration tokens (no external email required). */
export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    createdByAccountId: uuid("created_by_account_id"),
    note: text("note"),
    maxUses: integer("max_uses").notNull().default(1),
    useCount: integer("use_count").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("invites_hash_idx").on(t.tokenHash)],
);
