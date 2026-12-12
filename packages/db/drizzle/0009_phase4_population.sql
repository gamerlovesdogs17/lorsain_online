ALTER TABLE "politicians" ADD COLUMN IF NOT EXISTS "activity_status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "politicians" ADD COLUMN IF NOT EXISTS "reserved_at" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "politicians" ADD CONSTRAINT "politicians_activity_status_check"
    CHECK ("activity_status" IN ('active', 'inactive', 'reserve', 'retired'));
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "politicians" ADD CONSTRAINT "politicians_reserve_npc_only_check"
    CHECK (NOT ("activity_status" = 'reserve' AND "is_npc" = false));
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "politicians_activity_npc_idx" ON "politicians" USING btree ("activity_status","is_npc");--> statement-breakpoint
CREATE OR REPLACE FUNCTION politicians_prevent_human_to_npc()
RETURNS trigger AS $$
BEGIN
  IF NEW.is_npc IS TRUE AND OLD.is_npc IS FALSE THEN
    RAISE EXCEPTION 'human-created politicians must never become NPC-controlled';
  END IF;
  IF NEW.activity_status = 'reserve' AND NEW.is_npc IS FALSE THEN
    RAISE EXCEPTION 'human-created politicians cannot enter NPC reserve';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
DROP TRIGGER IF EXISTS politicians_prevent_human_to_npc_trg ON "politicians";--> statement-breakpoint
CREATE TRIGGER politicians_prevent_human_to_npc_trg
  BEFORE UPDATE ON "politicians"
  FOR EACH ROW
  EXECUTE PROCEDURE politicians_prevent_human_to_npc();
