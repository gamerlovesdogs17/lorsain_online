CREATE TABLE IF NOT EXISTS "issue_salience" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "issue_id" text NOT NULL,
  "geography_level" text DEFAULT 'national' NOT NULL,
  "geography_id" text DEFAULT 'TER' NOT NULL,
  "value" numeric NOT NULL,
  "game_date" text NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "issue_salience_geo_uidx" ON "issue_salience" ("issue_id","geography_level","geography_id","game_date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "issue_salience_issue_idx" ON "issue_salience" ("issue_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "politician_policy_positions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "politician_id" uuid NOT NULL,
  "issue_id" text NOT NULL,
  "position" numeric NOT NULL,
  "note" text,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "politician_policy_positions" ADD CONSTRAINT "politician_policy_positions_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pol_policy_pos_uidx" ON "politician_policy_positions" ("politician_id","issue_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pol_policy_pos_issue_idx" ON "politician_policy_positions" ("issue_id");
