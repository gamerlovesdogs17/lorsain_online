CREATE TABLE "political_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"politician_id" uuid NOT NULL,
	"tick_index" integer NOT NULL,
	"type" text NOT NULL,
	"cost" integer DEFAULT 1 NOT NULL,
	"target_type" text,
	"target_id" text,
	"payload" text,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "political_actions_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "politician_action_allowances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"politician_id" uuid NOT NULL,
	"tick_index" integer NOT NULL,
	"granted" integer NOT NULL,
	"spent" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "political_actions" ADD CONSTRAINT "political_actions_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "politician_action_allowances" ADD CONSTRAINT "politician_action_allowances_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "political_actions_pol_idx" ON "political_actions" USING btree ("politician_id");--> statement-breakpoint
CREATE UNIQUE INDEX "action_allowance_pol_tick_uidx" ON "politician_action_allowances" USING btree ("politician_id","tick_index");--> statement-breakpoint
CREATE INDEX "action_allowance_tick_idx" ON "politician_action_allowances" USING btree ("tick_index");