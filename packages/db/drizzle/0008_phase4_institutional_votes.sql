CREATE TABLE IF NOT EXISTS "institutional_votes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purpose" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"threshold_kind" text DEFAULT 'absolute_majority' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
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
CREATE TABLE IF NOT EXISTS "institutional_ballots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vote_id" uuid NOT NULL,
	"politician_id" uuid NOT NULL,
	"vote" text NOT NULL,
	"voted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"followed_whip" boolean
);
--> statement-breakpoint
ALTER TABLE "ministerial_censure_motions" ADD COLUMN IF NOT EXISTS "vote_id" uuid;
--> statement-breakpoint
ALTER TABLE "court_nominations" ADD COLUMN IF NOT EXISTS "vote_id" uuid;
--> statement-breakpoint
ALTER TABLE "presidential_terms" ADD COLUMN IF NOT EXISTS "assumed_game_date" text;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "institutional_ballots" ADD CONSTRAINT "institutional_ballots_vote_id_institutional_votes_id_fk" FOREIGN KEY ("vote_id") REFERENCES "public"."institutional_votes"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "institutional_ballots" ADD CONSTRAINT "institutional_ballots_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "inst_ballot_vote_pol_uidx" ON "institutional_ballots" USING btree ("vote_id","politician_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "inst_vote_purpose_status_idx" ON "institutional_votes" USING btree ("purpose","status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "inst_vote_subject_idx" ON "institutional_votes" USING btree ("subject_id");
--> statement-breakpoint
-- Backfill assumed_game_date from assumed_at where missing
UPDATE "presidential_terms"
SET "assumed_game_date" = to_char(("assumed_at" AT TIME ZONE 'UTC'), 'YYYY-MM-DD')
WHERE "assumed_game_date" IS NULL AND "assumed_at" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ministerial_directives" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portfolio_id" text NOT NULL,
	"issued_by" uuid NOT NULL,
	"lever" text NOT NULL,
	"delta" integer NOT NULL,
	"title" text NOT NULL,
	"note" text,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "min_directive_portfolio_idx" ON "ministerial_directives" USING btree ("portfolio_id");
