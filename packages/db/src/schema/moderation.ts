import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { politicians } from "./politicians";
import { portraitVariants } from "./gameplay";

export const CONTENT_REPORT_CATEGORIES = [
  "inappropriate",
  "impersonation",
  "hate",
  "spam",
  "other",
] as const;

/** Allowed content_reports.target_type values. */
export const CONTENT_REPORT_TARGET_TYPES = [
  "portrait",
  "message",
  "thread_message",
  "statement",
  "statement_reply",
  "bio",
] as const;

export const CONTENT_REPORT_STATUSES = ["open", "dismissed", "actioned", "escalated"] as const;

export const SANCTION_KINDS = ["suspension", "ban"] as const;

export const APPEAL_STATUSES = ["open", "accepted", "rejected"] as const;

export const contentReports = pgTable(
  "content_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterAccountId: uuid("reporter_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    // target_type: message | statement | thread_message | bio | portrait | statement_reply
    targetType: text("target_type").notNull(),
    targetPoliticianId: uuid("target_politician_id").references(() => politicians.id, {
      onDelete: "cascade",
    }),
    targetPortraitVariantId: uuid("target_portrait_variant_id").references(
      () => portraitVariants.id,
      { onDelete: "set null" },
    ),
    /** UUID of the reported row (message, statement, reply, thread message). */
    targetContentId: uuid("target_content_id"),
    category: text("category").notNull(),
    details: text("details"),
    status: text("status").notNull().default("open"), // open | dismissed | actioned | escalated
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolverAccountId: uuid("resolver_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    resolutionNote: text("resolution_note"),
  },
  (t) => [
    index("reports_status_idx").on(t.status),
    index("reports_reporter_idx").on(t.reporterAccountId),
    index("reports_target_content_idx").on(t.targetType, t.targetContentId),
  ],
);

/**
 * Immutable moderator/admin action log.
 * Prefer also writing audit_log with eventType moderation.* for the canonical trail.
 */
export const moderationActions = pgTable(
  "moderation_actions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorAccountId: uuid("actor_account_id").references(() => accounts.id, { onDelete: "set null" }),
    actionType: text("action_type").notNull(),
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id"),
    payload: jsonb("payload").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("moderation_actions_created_idx").on(t.createdAt)],
);

export const accountSanctions = pgTable(
  "account_sanctions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    politicianId: uuid("politician_id").references(() => politicians.id, { onDelete: "set null" }),
    kind: text("kind").notNull(), // suspension | ban
    reason: text("reason").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    issuedByAccountId: uuid("issued_by_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    relatedReportId: uuid("related_report_id").references(() => contentReports.id, {
      onDelete: "set null",
    }),
    liftedAt: timestamp("lifted_at", { withTimezone: true }),
    liftedByAccountId: uuid("lifted_by_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sanctions_account_idx").on(t.accountId)],
);

export const moderationAppeals = pgTable(
  "moderation_appeals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    reportId: uuid("report_id").references(() => contentReports.id, { onDelete: "set null" }),
    reason: text("reason").notNull(),
    status: text("status").notNull().default("open"), // open | accepted | rejected
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolverAccountId: uuid("resolver_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    resolutionNote: text("resolution_note"),
  },
  (t) => [index("appeals_status_idx").on(t.status)],
);

/** Soft-signal hashes for duplicate-registration heuristics (not hard bans). */
export const registrationFingerprints = pgTable(
  "registration_fingerprints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    ipHash: text("ip_hash").notNull(),
    deviceHash: text("device_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("registration_fingerprints_ip_idx").on(t.ipHash),
    index("registration_fingerprints_device_idx").on(t.deviceHash),
    index("registration_fingerprints_account_idx").on(t.accountId),
  ],
);

export const emailVerificationTokens = pgTable(
  "email_verification_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("email_verify_account_idx").on(t.accountId)],
);
