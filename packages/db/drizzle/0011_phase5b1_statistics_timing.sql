CREATE TABLE IF NOT EXISTS "statistic_observations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "indicator" text NOT NULL,
  "label" text NOT NULL,
  "unit" text DEFAULT 'index' NOT NULL,
  "geography_level" text DEFAULT 'national' NOT NULL,
  "geography_id" text DEFAULT 'TER' NOT NULL,
  "game_date" text NOT NULL,
  "tick_index" numeric NOT NULL,
  "value" numeric NOT NULL,
  "source" text DEFAULT 'simulation' NOT NULL,
  "meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "stat_obs_unique"
  ON "statistic_observations" ("indicator","geography_level","geography_id","game_date");
CREATE INDEX IF NOT EXISTS "stat_obs_indicator_idx" ON "statistic_observations" ("indicator");
CREATE INDEX IF NOT EXISTS "stat_obs_date_idx" ON "statistic_observations" ("game_date");
