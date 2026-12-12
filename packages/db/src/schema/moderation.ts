import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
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

export const contentReports = pgTable(
  "content_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterAccountId: uuid("reporter_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(), // portrait | message | bio
    targetPoliticianId: uuid("target_politician_id").references(() => politicians.id, {
      onDelete: "cascade",
    }),
    targetPortraitVariantId: uuid("target_portrait_variant_id").references(
      () => portraitVariants.id,
      { onDelete: "set null" },
    ),
    category: text("category").notNull(),
    details: text("details"),
    status: text("status").notNull().default("open"), // open | dismissed | actioned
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
