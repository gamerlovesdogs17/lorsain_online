-- Phase 9 political ecosystem (formal migration)
-- Consolidates prior isolated SQL under packages/db/src/sql/:
--   phase9_npc_watermarks_commitments.sql
--   phase9_political_standing.sql
--   phase9_campaign_resources.sql
-- Plus interest_group_endorsements.
-- Idempotent (IF NOT EXISTS) for DBs that already applied manual SQL.

CREATE TABLE IF NOT EXISTS npc_decision_watermarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  politician_id uuid NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  kind text NOT NULL,
  last_completed_cycle integer NOT NULL DEFAULT -1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS npc_decision_wm_uidx
  ON npc_decision_watermarks (politician_id, kind);

CREATE TABLE IF NOT EXISTS political_commitments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_politician_id uuid NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  to_politician_id uuid NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  context text NOT NULL,
  status text NOT NULL DEFAULT 'explicit',
  subject_ref text,
  election_id uuid REFERENCES elections(id) ON DELETE SET NULL,
  bill_id uuid,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  withdrawn_at timestamptz
);
CREATE INDEX IF NOT EXISTS commitments_from_idx ON political_commitments (from_politician_id);
CREATE INDEX IF NOT EXISTS commitments_to_idx ON political_commitments (to_politician_id);
CREATE UNIQUE INDEX IF NOT EXISTS commitments_active_pair_ctx_uidx
  ON political_commitments (from_politician_id, to_politician_id, context)
  WHERE withdrawn_at IS NULL;

CREATE TABLE IF NOT EXISTS politician_political_standing (
  politician_id uuid PRIMARY KEY REFERENCES politicians(id) ON DELETE CASCADE,
  public_recognition numeric NOT NULL DEFAULT 0.12,
  constituency_familiarity numeric NOT NULL DEFAULT 0.15,
  party_influence numeric NOT NULL DEFAULT 0.1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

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

CREATE TABLE IF NOT EXISTS interest_group_endorsements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id text NOT NULL,
  politician_id uuid NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  election_id uuid REFERENCES elections(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'endorsed',
  alignment numeric NOT NULL DEFAULT 0,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz
);
CREATE INDEX IF NOT EXISTS ig_endorsements_pol_idx
  ON interest_group_endorsements (politician_id);
CREATE UNIQUE INDEX IF NOT EXISTS ig_endorsements_general_uidx
  ON interest_group_endorsements (group_id, politician_id)
  WHERE withdrawn_at IS NULL AND election_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ig_endorsements_election_uidx
  ON interest_group_endorsements (group_id, politician_id, election_id)
  WHERE withdrawn_at IS NULL AND election_id IS NOT NULL;
