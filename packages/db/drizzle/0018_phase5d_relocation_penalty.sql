-- Phase 5D: bounded relocation electoral support penalty payload (null = none).
ALTER TABLE politicians ADD COLUMN IF NOT EXISTS relocation_penalty jsonb;
