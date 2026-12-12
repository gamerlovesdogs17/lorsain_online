CREATE TABLE "account_safety_settings" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"communications_acknowledged_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "political_statements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author_politician_id" uuid NOT NULL,
	"party_id" uuid,
	"audience" text DEFAULT 'public' NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"moderation_status" text DEFAULT 'approved' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "politician_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"blocker_politician_id" uuid NOT NULL,
	"blocked_politician_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "politician_mutes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"muter_politician_id" uuid NOT NULL,
	"muted_politician_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "politician_presence" (
	"politician_id" uuid PRIMARY KEY NOT NULL,
	"show_online" boolean DEFAULT false NOT NULL,
	"appear_offline" boolean DEFAULT false NOT NULL,
	"last_seen_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "channel" text DEFAULT 'ic' NOT NULL;--> statement-breakpoint
ALTER TABLE "account_safety_settings" ADD CONSTRAINT "account_safety_settings_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "political_statements" ADD CONSTRAINT "political_statements_author_politician_id_politicians_id_fk" FOREIGN KEY ("author_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "political_statements" ADD CONSTRAINT "political_statements_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "politician_blocks" ADD CONSTRAINT "politician_blocks_blocker_politician_id_politicians_id_fk" FOREIGN KEY ("blocker_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "politician_blocks" ADD CONSTRAINT "politician_blocks_blocked_politician_id_politicians_id_fk" FOREIGN KEY ("blocked_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "politician_mutes" ADD CONSTRAINT "politician_mutes_muter_politician_id_politicians_id_fk" FOREIGN KEY ("muter_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "politician_mutes" ADD CONSTRAINT "politician_mutes_muted_politician_id_politicians_id_fk" FOREIGN KEY ("muted_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "politician_presence" ADD CONSTRAINT "politician_presence_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "statements_author_idx" ON "political_statements" USING btree ("author_politician_id");--> statement-breakpoint
CREATE UNIQUE INDEX "blocks_pair_uidx" ON "politician_blocks" USING btree ("blocker_politician_id","blocked_politician_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mutes_pair_uidx" ON "politician_mutes" USING btree ("muter_politician_id","muted_politician_id");--> statement-breakpoint
CREATE INDEX "messages_recipient_idx" ON "messages" USING btree ("recipient_id");--> statement-breakpoint
CREATE INDEX "messages_sender_idx" ON "messages" USING btree ("sender_id");