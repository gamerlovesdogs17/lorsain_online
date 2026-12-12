CREATE TABLE IF NOT EXISTS "published_polls" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "pollster_id" text NOT NULL,
  "pollster_name" text NOT NULL,
  "scope" text DEFAULT 'national' NOT NULL,
  "geography_id" text DEFAULT 'TER' NOT NULL,
  "election_id" uuid,
  "fieldwork_start" text NOT NULL,
  "fieldwork_end" text NOT NULL,
  "sample_size" integer NOT NULL,
  "method" text DEFAULT 'likely_voter' NOT NULL,
  "results" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "undecided_pct" numeric DEFAULT '0' NOT NULL,
  "game_date" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "published_polls_date_idx" ON "published_polls" ("game_date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "published_polls_pollster_idx" ON "published_polls" ("pollster_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "published_polls_election_idx" ON "published_polls" ("election_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "party_platform_positions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "party_id" uuid NOT NULL,
  "issue_id" text NOT NULL,
  "position" numeric NOT NULL,
  "summary" text,
  "updated_by_politician_id" uuid,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "party_platform_party_idx" ON "party_platform_positions" ("party_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "party_platform_party_issue_uidx" ON "party_platform_positions" ("party_id","issue_id");
