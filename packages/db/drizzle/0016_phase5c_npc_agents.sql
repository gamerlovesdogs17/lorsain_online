CREATE TABLE IF NOT EXISTS "npc_agent_profiles" (
  "politician_id" uuid PRIMARY KEY NOT NULL,
  "ideology" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "traits" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "issue_priorities" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "ambition" numeric DEFAULT '0.5' NOT NULL,
  "party_loyalty" numeric DEFAULT '0.5' NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "npc_agent_profiles" ADD CONSTRAINT "npc_agent_profiles_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "npc_agent_goals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "politician_id" uuid NOT NULL,
  "goal_type" text NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "horizon" text DEFAULT 'medium' NOT NULL,
  "target_ref" text,
  "priority" numeric DEFAULT '0.5' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "npc_agent_goals" ADD CONSTRAINT "npc_agent_goals_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "npc_goals_pol_idx" ON "npc_agent_goals" ("politician_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "npc_goals_status_idx" ON "npc_agent_goals" ("status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "npc_agent_relationships" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "from_politician_id" uuid NOT NULL,
  "to_politician_id" uuid NOT NULL,
  "affinity" numeric DEFAULT '0' NOT NULL,
  "trust" numeric DEFAULT '0' NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "npc_agent_relationships" ADD CONSTRAINT "npc_agent_relationships_from_politician_id_politicians_id_fk" FOREIGN KEY ("from_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "npc_agent_relationships" ADD CONSTRAINT "npc_agent_relationships_to_politician_id_politicians_id_fk" FOREIGN KEY ("to_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "npc_rel_pair_uidx" ON "npc_agent_relationships" ("from_politician_id","to_politician_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "npc_rel_from_idx" ON "npc_agent_relationships" ("from_politician_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "npc_agent_memories" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "politician_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "other_politician_id" uuid,
  "summary" text NOT NULL,
  "valence" numeric DEFAULT '0' NOT NULL,
  "durability" text DEFAULT 'normal' NOT NULL,
  "game_date" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "npc_agent_memories" ADD CONSTRAINT "npc_agent_memories_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "npc_mem_pol_idx" ON "npc_agent_memories" ("politician_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "npc_agent_decision_log" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "politician_id" uuid NOT NULL,
  "decision_type" text NOT NULL,
  "subject_ref" text,
  "choice" text NOT NULL,
  "game_date" text NOT NULL,
  "tick_index" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "npc_agent_decision_log" ADD CONSTRAINT "npc_agent_decision_log_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "npc_decision_pol_idx" ON "npc_agent_decision_log" ("politician_id");
