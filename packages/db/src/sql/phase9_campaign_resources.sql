-- Phase 9: campaign funds / volunteers per candidacy race
CREATE TABLE IF NOT EXISTS campaign_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id uuid NOT NULL REFERENCES elections(id) ON DELETE CASCADE,
  politician_id uuid NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  funds numeric NOT NULL DEFAULT 0,
  volunteers numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS campaign_resources_uidx
  ON campaign_resources (election_id, politician_id);
