-- Phase 9 additive tables (apply on isolated / stage DBs before relying on tick claims)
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
