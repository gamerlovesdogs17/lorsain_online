-- Include tick_index in uniqueness so catch-up cannot collapse multiple ticks
-- onto one game_date observation row.
DROP INDEX IF EXISTS "stat_obs_unique";
CREATE UNIQUE INDEX IF NOT EXISTS "stat_obs_unique_tick"
  ON "statistic_observations" ("indicator","geography_level","geography_id","game_date","tick_index");
CREATE INDEX IF NOT EXISTS "stat_obs_tick_idx" ON "statistic_observations" ("tick_index");
