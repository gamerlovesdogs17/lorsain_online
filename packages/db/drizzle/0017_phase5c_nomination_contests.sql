CREATE UNIQUE INDEX IF NOT EXISTS "published_polls_pollster_date_uidx" ON "published_polls" ("pollster_id","game_date");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "party_leadership_ballots" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "contest_id" uuid NOT NULL,
  "voter_politician_id" uuid NOT NULL,
  "ranking" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "weight" numeric DEFAULT '1' NOT NULL,
  "cast_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "leadership_ballot_uidx" ON "party_leadership_ballots" ("contest_id","voter_politician_id");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "party_leadership_ballots" ADD CONSTRAINT "party_leadership_ballots_contest_id_party_leadership_contests_id_fk" FOREIGN KEY ("contest_id") REFERENCES "public"."party_leadership_contests"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "party_leadership_ballots" ADD CONSTRAINT "party_leadership_ballots_voter_politician_id_politicians_id_fk" FOREIGN KEY ("voter_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "party_nomination_contests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "election_id" uuid NOT NULL,
  "party_id" uuid NOT NULL,
  "status" text DEFAULT 'open' NOT NULL,
  "method" text NOT NULL,
  "opens_at" timestamp with time zone DEFAULT now() NOT NULL,
  "closes_at" timestamp with time zone,
  "resolved_at" timestamp with time zone,
  "winner_politician_id" uuid,
  "result" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "party_nom_contest_uidx" ON "party_nomination_contests" ("election_id","party_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "party_nom_contest_status_idx" ON "party_nomination_contests" ("status");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "party_nomination_contests" ADD CONSTRAINT "party_nomination_contests_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "party_nomination_contests" ADD CONSTRAINT "party_nomination_contests_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "party_nomination_contests" ADD CONSTRAINT "party_nomination_contests_winner_politician_id_politicians_id_fk" FOREIGN KEY ("winner_politician_id") REFERENCES "public"."politicians"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "party_nomination_contestants" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "contest_id" uuid NOT NULL,
  "politician_id" uuid NOT NULL,
  "filed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "party_nom_contestant_uidx" ON "party_nomination_contestants" ("contest_id","politician_id");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "party_nomination_contestants" ADD CONSTRAINT "party_nomination_contestants_contest_id_party_nomination_contests_id_fk" FOREIGN KEY ("contest_id") REFERENCES "public"."party_nomination_contests"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "party_nomination_contestants" ADD CONSTRAINT "party_nomination_contestants_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "party_nomination_ballots" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "contest_id" uuid NOT NULL,
  "voter_politician_id" uuid NOT NULL,
  "ranking" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "weight" numeric DEFAULT '1' NOT NULL,
  "cast_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "party_nom_ballot_uidx" ON "party_nomination_ballots" ("contest_id","voter_politician_id");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "party_nomination_ballots" ADD CONSTRAINT "party_nomination_ballots_contest_id_party_nomination_contests_id_fk" FOREIGN KEY ("contest_id") REFERENCES "public"."party_nomination_contests"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "party_nomination_ballots" ADD CONSTRAINT "party_nomination_ballots_voter_politician_id_politicians_id_fk" FOREIGN KEY ("voter_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
