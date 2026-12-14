-- Phase 9: political standing for unelected / organizing gameplay
CREATE TABLE IF NOT EXISTS politician_political_standing (
  politician_id uuid PRIMARY KEY REFERENCES politicians(id) ON DELETE CASCADE,
  public_recognition numeric NOT NULL DEFAULT 0.12,
  constituency_familiarity numeric NOT NULL DEFAULT 0.15,
  party_influence numeric NOT NULL DEFAULT 0.1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
