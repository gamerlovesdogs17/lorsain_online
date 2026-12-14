import { sql } from "drizzle-orm";
import {
  boolean,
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
import { parties } from "./parties";
import { elections } from "./gameplay";
import { constituencies } from "./geography";

/** Explicit human political endorsements (not NPC affinity scores). */
export const politicalEndorsements = pgTable(
  "political_endorsements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromPoliticianId: uuid("from_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    toPoliticianId: uuid("to_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    context: text("context").notNull().default("general"),
    electionId: uuid("election_id").references(() => elections.id, { onDelete: "set null" }),
    statement: text("statement"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
  },
  (t) => [
    index("endorsements_to_idx").on(t.toPoliticianId),
    index("endorsements_from_idx").on(t.fromPoliticianId),
    // One active endorsement per (from, to, context) — withdrawn rows may re-endorse later
    uniqueIndex("endorsements_active_pair_ctx_uidx")
      .on(t.fromPoliticianId, t.toPoliticianId, t.context)
      .where(sql`${t.withdrawnAt} is null`),
  ],
);

/**
 * Persistent political commitments (legislative support, leadership, campaign, etc.).
 * Distinct from informal affinity and from completed endorsements.
 */
export const politicalCommitments = pgTable(
  "political_commitments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromPoliticianId: uuid("from_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    toPoliticianId: uuid("to_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    /** legislative | leadership | campaign | organizational | policy */
    context: text("context").notNull(),
    /** informal_interest | likely_support | explicit | fulfilled | withdrawn */
    status: text("status").notNull().default("explicit"),
    subjectRef: text("subject_ref"),
    electionId: uuid("election_id").references(() => elections.id, { onDelete: "set null" }),
    billId: uuid("bill_id"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
  },
  (t) => [
    index("commitments_from_idx").on(t.fromPoliticianId),
    index("commitments_to_idx").on(t.toPoliticianId),
    uniqueIndex("commitments_active_pair_ctx_uidx")
      .on(t.fromPoliticianId, t.toPoliticianId, t.context)
      .where(sql`${t.withdrawnAt} is null`),
  ],
);

/**
 * Persistent political standing for humans and NPCs.
 * Soft-capped metrics used by career/placement and unelected gameplay.
 */
export const politicianPoliticalStanding = pgTable("politician_political_standing", {
  politicianId: uuid("politician_id")
    .primaryKey()
    .references(() => politicians.id, { onDelete: "cascade" }),
  publicRecognition: numeric("public_recognition").notNull().default("0.12"),
  constituencyFamiliarity: numeric("constituency_familiarity").notNull().default("0.15"),
  partyInfluence: numeric("party_influence").notNull().default("0.1"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Public political alliances declared by humans. */
export const politicalAlliances = pgTable(
  "political_alliances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    politicianAId: uuid("politician_a_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    politicianBId: uuid("politician_b_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    label: text("label").notNull().default("Working alliance"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [index("alliances_a_idx").on(t.politicianAId)],
);

/** Hidden NPC affinity — never exposed raw to clients. */
export const npcAffinities = pgTable(
  "npc_affinities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromPoliticianId: uuid("from_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    toPoliticianId: uuid("to_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    affinity: integer("affinity").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("npc_affinity_pair_uidx").on(t.fromPoliticianId, t.toPoliticianId),
  ],
);

/** Party leadership contests / vacancies. */
export const partyLeadershipContests = pgTable("party_leadership_contests", {
  id: uuid("id").primaryKey().defaultRandom(),
  partyId: uuid("party_id")
    .notNull()
    .references(() => parties.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("open"),
  reason: text("reason").notNull().default("vacancy"),
  openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
  closesAt: timestamp("closes_at", { withTimezone: true }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  winnerPoliticianId: uuid("winner_politician_id").references(() => politicians.id, {
    onDelete: "set null",
  }),
});

export const partyLeadershipCandidacies = pgTable(
  "party_leadership_candidacies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    contestId: uuid("contest_id")
      .notNull()
      .references(() => partyLeadershipContests.id, { onDelete: "cascade" }),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    declaredAt: timestamp("declared_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("leadership_cand_uidx").on(t.contestId, t.politicianId)],
);

/** Ranked ballots for party leadership contests (RCV / IRV). */
export const partyLeadershipBallots = pgTable(
  "party_leadership_ballots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    contestId: uuid("contest_id")
      .notNull()
      .references(() => partyLeadershipContests.id, { onDelete: "cascade" }),
    voterPoliticianId: uuid("voter_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    ranking: jsonb("ranking").notNull().default([]),
    weight: numeric("weight").notNull().default("1"),
    castAt: timestamp("cast_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("leadership_ballot_uidx").on(t.contestId, t.voterPoliticianId)],
);

/**
 * Contested party nomination for a specific election (membership / convention RCV).
 * Distinct from party_nominations approval rows.
 */
export const partyNominationContests = pgTable(
  "party_nomination_contests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    partyId: uuid("party_id")
      .notNull()
      .references(() => parties.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("open"),
    method: text("method").notNull(),
    opensAt: timestamp("opens_at", { withTimezone: true }).notNull().defaultNow(),
    closesAt: timestamp("closes_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    winnerPoliticianId: uuid("winner_politician_id").references(() => politicians.id, {
      onDelete: "set null",
    }),
    result: jsonb("result").notNull().default({}),
  },
  (t) => [
    uniqueIndex("party_nom_contest_uidx").on(t.electionId, t.partyId),
    index("party_nom_contest_status_idx").on(t.status),
  ],
);

export const partyNominationContestants = pgTable(
  "party_nomination_contestants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    contestId: uuid("contest_id")
      .notNull()
      .references(() => partyNominationContests.id, { onDelete: "cascade" }),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    filedAt: timestamp("filed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("party_nom_contestant_uidx").on(t.contestId, t.politicianId)],
);

export const partyNominationBallots = pgTable(
  "party_nomination_ballots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    contestId: uuid("contest_id")
      .notNull()
      .references(() => partyNominationContests.id, { onDelete: "cascade" }),
    voterPoliticianId: uuid("voter_politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    ranking: jsonb("ranking").notNull().default([]),
    weight: numeric("weight").notNull().default("1"),
    castAt: timestamp("cast_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("party_nom_ballot_uidx").on(t.contestId, t.voterPoliticianId)],
);

/** Hidden electorate + campaign momentum per election (scoped; not full world dump). */
export const electionElectorates = pgTable("election_electorates", {
  electionId: uuid("election_id")
    .primaryKey()
    .references(() => elections.id, { onDelete: "cascade" }),
  constituencyId: text("constituency_id").references(() => constituencies.id),
  /** Hidden support vector + seed — never return to clients as-is */
  hiddenState: jsonb("hidden_state").notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Party nomination for a candidacy (authority depends on party rules). */
export const partyNominations = pgTable(
  "party_nominations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    partyId: uuid("party_id")
      .notNull()
      .references(() => parties.id, { onDelete: "cascade" }),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    nominatedByPoliticianId: uuid("nominated_by_politician_id").references(() => politicians.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull().default("approved"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("party_nom_election_pol_uidx").on(t.electionId, t.politicianId)],
);

export const campaignActionLog = pgTable(
  "campaign_action_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    actionType: text("action_type").notNull(),
    cost: integer("cost").notNull().default(1),
    tickIndex: integer("tick_index").notNull(),
    payload: jsonb("payload").notNull().default({}),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("campaign_log_election_idx").on(t.electionId)],
);

/** Per-race campaign funds / volunteers — soft-capped, consumed by ads / boosts outreach. */
export const campaignResources = pgTable(
  "campaign_resources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    funds: numeric("funds").notNull().default("0"),
    volunteers: numeric("volunteers").notNull().default("0"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("campaign_resources_uidx").on(t.electionId, t.politicianId)],
);

/**
 * Interest-group endorsements / refusals (Phase 9 ecosystem).
 * group_id is a catalogue key (ig_*), not a FK table.
 */
export const interestGroupEndorsements = pgTable(
  "interest_group_endorsements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: text("group_id").notNull(),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    electionId: uuid("election_id").references(() => elections.id, { onDelete: "set null" }),
    status: text("status").notNull().default("endorsed"),
    alignment: numeric("alignment").notNull().default("0"),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
  },
  (t) => [index("ig_endorsements_pol_idx").on(t.politicianId)],
);

/** Extend election lifecycle fields via side table for filing/campaign/vote windows. */
export const electionWindows = pgTable("election_windows", {
  electionId: uuid("election_id")
    .primaryKey()
    .references(() => elections.id, { onDelete: "cascade" }),
  filingOpensAt: timestamp("filing_opens_at", { withTimezone: true }).notNull(),
  filingClosesAt: timestamp("filing_closes_at", { withTimezone: true }).notNull(),
  campaignOpensAt: timestamp("campaign_opens_at", { withTimezone: true }).notNull(),
  campaignClosesAt: timestamp("campaign_closes_at", { withTimezone: true }).notNull(),
  votingOpensAt: timestamp("voting_opens_at", { withTimezone: true }).notNull(),
  votingClosesAt: timestamp("voting_closes_at", { withTimezone: true }).notNull(),
  title: text("title").notNull().default("Assembly by-election"),
  seats: integer("seats").notNull().default(1),
});
