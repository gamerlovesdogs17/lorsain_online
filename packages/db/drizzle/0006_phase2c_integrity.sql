ALTER TABLE "elections" ADD COLUMN IF NOT EXISTS "counting_claimed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "elections" ADD COLUMN IF NOT EXISTS "counting_claimed_by" text;--> statement-breakpoint
ALTER TABLE "elections" ADD COLUMN IF NOT EXISTS "counting_lease_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sim_commands" ADD COLUMN IF NOT EXISTS "claimed_at" timestamp with time zone;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "legislative_votes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"bill_version" integer DEFAULT 1 NOT NULL,
	"threshold_kind" text DEFAULT 'absolute_majority' NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"opens_at" timestamp with time zone NOT NULL,
	"closes_at" timestamp with time zone NOT NULL,
	"yes_count" integer DEFAULT 0 NOT NULL,
	"no_count" integer DEFAULT 0 NOT NULL,
	"abstain_count" integer DEFAULT 0 NOT NULL,
	"passed" boolean,
	"resolved_at" timestamp with time zone,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "legislative_ballots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vote_id" uuid NOT NULL,
	"politician_id" uuid NOT NULL,
	"vote" text NOT NULL,
	"voted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"followed_whip" boolean
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bill_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"title" text NOT NULL,
	"summary" text,
	"body" text,
	"provisions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"note" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bill_amendments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"sponsor_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body_delta" text,
	"provisions_delta" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'proposed' NOT NULL,
	"vote_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "committees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL UNIQUE,
	"short_name" text NOT NULL,
	"jurisdiction" text DEFAULT 'national' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "committee_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"committee_id" uuid NOT NULL,
	"politician_id" uuid NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bill_referrals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"committee_id" uuid NOT NULL,
	"referred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reported_at" timestamp with time zone,
	"report" text,
	"recommendation" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bill_debate_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"body" text NOT NULL,
	"reply_to_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "whip_instructions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vote_id" uuid NOT NULL,
	"party_id" uuid NOT NULL,
	"issued_by" uuid NOT NULL,
	"recommendation" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "policy_effect_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"bill_short_code" text NOT NULL,
	"lever" text NOT NULL,
	"delta" text NOT NULL,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL,
	"idempotency_key" text NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "leg_ballot_vote_pol_uidx" ON "legislative_ballots" USING btree ("vote_id","politician_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bill_version_uidx" ON "bill_versions" USING btree ("bill_id","version");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "committee_mem_pol_idx" ON "committee_memberships" USING btree ("politician_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bill_debate_bill_idx" ON "bill_debate_messages" USING btree ("bill_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "policy_ledger_bill_idx" ON "policy_effect_ledger" USING btree ("bill_id");--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "legislative_votes" ADD CONSTRAINT "legislative_votes_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "legislative_ballots" ADD CONSTRAINT "legislative_ballots_vote_id_legislative_votes_id_fk" FOREIGN KEY ("vote_id") REFERENCES "public"."legislative_votes"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "legislative_ballots" ADD CONSTRAINT "legislative_ballots_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "bill_versions" ADD CONSTRAINT "bill_versions_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "policy_effect_ledger" ADD CONSTRAINT "policy_effect_ledger_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
