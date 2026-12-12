CREATE TABLE IF NOT EXISTS "ministerial_portfolios" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"description" text,
	"levers" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cabinet_appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portfolio_id" text NOT NULL,
	"politician_id" uuid NOT NULL,
	"appointed_by" uuid NOT NULL,
	"assumed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"vacated_at" timestamp with time zone,
	"vacation_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "coalition_agreements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"proposed_by" uuid,
	"body" text,
	"commitments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"party_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ratified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ministerial_censure_motions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"target_politician_id" uuid NOT NULL,
	"portfolio_id" text,
	"tabled_by" uuid NOT NULL,
	"status" text DEFAULT 'tabled' NOT NULL,
	"rationale" text,
	"opens_at" timestamp with time zone,
	"closes_at" timestamp with time zone,
	"yes_count" integer DEFAULT 0 NOT NULL,
	"no_count" integer DEFAULT 0 NOT NULL,
	"abstain_count" integer DEFAULT 0 NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "court_nominations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nominee_id" uuid NOT NULL,
	"nominated_by" uuid NOT NULL,
	"seat_label" text DEFAULT 'Constitutional Court' NOT NULL,
	"status" text DEFAULT 'nominated' NOT NULL,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "presidential_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"politician_id" uuid NOT NULL,
	"election_id" uuid,
	"term_index" integer DEFAULT 1 NOT NULL,
	"elected_at" timestamp with time zone,
	"assumed_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"end_reason" text,
	"acting_for" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "government_programme_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'planned' NOT NULL,
	"bill_id" uuid,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"created_by_account_id" uuid,
	"note" text,
	"max_uses" integer DEFAULT 1 NOT NULL,
	"use_count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invites_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cabinet_appointments" ADD CONSTRAINT "cabinet_appointments_portfolio_id_ministerial_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."ministerial_portfolios"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cabinet_appointments" ADD CONSTRAINT "cabinet_appointments_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cabinet_appointments" ADD CONSTRAINT "cabinet_appointments_appointed_by_politicians_id_fk" FOREIGN KEY ("appointed_by") REFERENCES "public"."politicians"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "coalition_agreements" ADD CONSTRAINT "coalition_agreements_proposed_by_politicians_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."politicians"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "ministerial_censure_motions" ADD CONSTRAINT "ministerial_censure_motions_target_politician_id_politicians_id_fk" FOREIGN KEY ("target_politician_id") REFERENCES "public"."politicians"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "ministerial_censure_motions" ADD CONSTRAINT "ministerial_censure_motions_portfolio_id_ministerial_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."ministerial_portfolios"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "ministerial_censure_motions" ADD CONSTRAINT "ministerial_censure_motions_tabled_by_politicians_id_fk" FOREIGN KEY ("tabled_by") REFERENCES "public"."politicians"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "court_nominations" ADD CONSTRAINT "court_nominations_nominee_id_politicians_id_fk" FOREIGN KEY ("nominee_id") REFERENCES "public"."politicians"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "court_nominations" ADD CONSTRAINT "court_nominations_nominated_by_politicians_id_fk" FOREIGN KEY ("nominated_by") REFERENCES "public"."politicians"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "presidential_terms" ADD CONSTRAINT "presidential_terms_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "presidential_terms" ADD CONSTRAINT "presidential_terms_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "presidential_terms" ADD CONSTRAINT "presidential_terms_acting_for_politicians_id_fk" FOREIGN KEY ("acting_for") REFERENCES "public"."politicians"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cabinet_portfolio_live_idx" ON "cabinet_appointments" USING btree ("portfolio_id","vacated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cabinet_politician_idx" ON "cabinet_appointments" USING btree ("politician_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "coalition_status_idx" ON "coalition_agreements" USING btree ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "censure_status_idx" ON "ministerial_censure_motions" USING btree ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "court_nom_status_idx" ON "court_nominations" USING btree ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pres_term_politician_idx" ON "presidential_terms" USING btree ("politician_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pres_term_election_uidx" ON "presidential_terms" USING btree ("election_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gov_prog_status_idx" ON "government_programme_items" USING btree ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invites_hash_idx" ON "invites" USING btree ("token_hash");
