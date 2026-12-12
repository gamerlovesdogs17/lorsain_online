-- Phase 6.1: official caucus/faction platforms (organizational; do not drive electorate sim).
CREATE TABLE IF NOT EXISTS "faction_platform_positions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "faction_id" uuid NOT NULL REFERENCES "party_factions"("id") ON DELETE CASCADE,
  "issue_id" text NOT NULL,
  "position" numeric NOT NULL,
  "summary" text,
  "updated_by_politician_id" uuid,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "faction_platform_faction_idx" ON "faction_platform_positions" ("faction_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "faction_platform_faction_issue_uidx" ON "faction_platform_positions" ("faction_id","issue_id");
