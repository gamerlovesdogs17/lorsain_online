-- Phase 4 communications + moderation
-- content_reports.target_type may be: message | statement | thread_message | bio | portrait | statement_reply

ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "suspended_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "anonymized_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "political_statements" ADD COLUMN IF NOT EXISTS "channel" text DEFAULT 'ic' NOT NULL;--> statement-breakpoint
ALTER TABLE "content_reports" ADD COLUMN IF NOT EXISTS "target_content_id" uuid;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notifications_account_created_idx" ON "notifications" USING btree ("account_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reports_target_content_idx" ON "content_reports" USING btree ("target_type","target_content_id");--> statement-breakpoint

-- Replace earlier draft conversation_* names if present (dev-only; empty or unused).
DROP TABLE IF EXISTS "conversation_messages" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "conversation_participants" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "conversation_threads" CASCADE;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "statement_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"statement_id" uuid NOT NULL,
	"author_politician_id" uuid NOT NULL,
	"body" text NOT NULL,
	"channel" text DEFAULT 'ic' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "message_threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"party_id" uuid,
	"coalition_agreement_id" uuid,
	"created_by_politician_id" uuid NOT NULL,
	"max_participants" integer DEFAULT 20 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "message_thread_participants" (
	"thread_id" uuid NOT NULL,
	"politician_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	"last_read_at" timestamp with time zone,
	CONSTRAINT "message_thread_participants_pk" PRIMARY KEY ("thread_id","politician_id")
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "thread_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"sender_politician_id" uuid NOT NULL,
	"body" text NOT NULL,
	"channel" text DEFAULT 'ic' NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "moderation_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_account_id" uuid,
	"action_type" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" uuid,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "account_sanctions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"politician_id" uuid,
	"kind" text NOT NULL,
	"reason" text NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"issued_by_account_id" uuid,
	"related_report_id" uuid,
	"lifted_at" timestamp with time zone,
	"lifted_by_account_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "moderation_appeals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"report_id" uuid,
	"reason" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolver_account_id" uuid,
	"resolution_note" text
);--> statement-breakpoint

-- Align draft appeals schema if an older 0010 created body/sanction columns.
DO $$ BEGIN
  ALTER TABLE "moderation_appeals" ADD COLUMN IF NOT EXISTS "reason" text;
EXCEPTION WHEN duplicate_column THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  UPDATE "moderation_appeals" SET "reason" = COALESCE("reason", "body", '') WHERE "reason" IS NULL OR "reason" = '';
EXCEPTION WHEN undefined_column THEN null; END $$;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "registration_fingerprints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"ip_hash" text NOT NULL,
	"device_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint

DO $$ BEGIN
  ALTER TABLE "statement_replies" ADD CONSTRAINT "statement_replies_statement_id_political_statements_id_fk" FOREIGN KEY ("statement_id") REFERENCES "public"."political_statements"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "statement_replies" ADD CONSTRAINT "statement_replies_author_politician_id_politicians_id_fk" FOREIGN KEY ("author_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_created_by_politician_id_politicians_id_fk" FOREIGN KEY ("created_by_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_coalition_agreement_id_coalition_agreements_id_fk" FOREIGN KEY ("coalition_agreement_id") REFERENCES "public"."coalition_agreements"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "message_thread_participants" ADD CONSTRAINT "message_thread_participants_thread_id_message_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."message_threads"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "message_thread_participants" ADD CONSTRAINT "message_thread_participants_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "thread_messages" ADD CONSTRAINT "thread_messages_thread_id_message_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."message_threads"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "thread_messages" ADD CONSTRAINT "thread_messages_sender_politician_id_politicians_id_fk" FOREIGN KEY ("sender_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_actor_account_id_accounts_id_fk" FOREIGN KEY ("actor_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "account_sanctions" ADD CONSTRAINT "account_sanctions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "account_sanctions" ADD CONSTRAINT "account_sanctions_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "account_sanctions" ADD CONSTRAINT "account_sanctions_issued_by_account_id_accounts_id_fk" FOREIGN KEY ("issued_by_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "account_sanctions" ADD CONSTRAINT "account_sanctions_related_report_id_content_reports_id_fk" FOREIGN KEY ("related_report_id") REFERENCES "public"."content_reports"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "account_sanctions" ADD CONSTRAINT "account_sanctions_lifted_by_account_id_accounts_id_fk" FOREIGN KEY ("lifted_by_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "moderation_appeals" ADD CONSTRAINT "moderation_appeals_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "moderation_appeals" ADD CONSTRAINT "moderation_appeals_report_id_content_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."content_reports"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "moderation_appeals" ADD CONSTRAINT "moderation_appeals_resolver_account_id_accounts_id_fk" FOREIGN KEY ("resolver_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "registration_fingerprints" ADD CONSTRAINT "registration_fingerprints_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "statement_replies_statement_idx" ON "statement_replies" USING btree ("statement_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_threads_kind_idx" ON "message_threads" USING btree ("kind");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_threads_created_by_idx" ON "message_threads" USING btree ("created_by_politician_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_thread_participants_pol_idx" ON "message_thread_participants" USING btree ("politician_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "thread_messages_thread_sent_idx" ON "thread_messages" USING btree ("thread_id","sent_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "moderation_actions_created_idx" ON "moderation_actions" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sanctions_account_idx" ON "account_sanctions" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "appeals_status_idx" ON "moderation_appeals" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "registration_fingerprints_ip_idx" ON "registration_fingerprints" USING btree ("ip_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "registration_fingerprints_device_idx" ON "registration_fingerprints" USING btree ("device_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "registration_fingerprints_account_idx" ON "registration_fingerprints" USING btree ("account_id");
