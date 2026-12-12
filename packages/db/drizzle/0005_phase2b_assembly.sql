CREATE TABLE "assembly_seats" (
	"id" text PRIMARY KEY NOT NULL,
	"constituency_id" text NOT NULL,
	"seat_index" integer NOT NULL,
	"politician_id" uuid,
	"party_id" uuid,
	"assumed_at" timestamp with time zone,
	"vacated_at" timestamp with time zone,
	"source_election_canon_id" text,
	"source_election_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assembly_seat_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seat_id" text NOT NULL,
	"politician_id" uuid NOT NULL,
	"party_id" uuid,
	"assumed_at" timestamp with time zone NOT NULL,
	"vacated_at" timestamp with time zone NOT NULL,
	"vacancy_reason" text DEFAULT 'election' NOT NULL,
	"source_election_id" uuid
);
--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "summary" text;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "provisions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "vote_opens_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "vote_closes_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "threshold" text DEFAULT 'simple_majority' NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "yes_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "no_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "abstain_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "presidential_decision" text;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "presidential_note" text;--> statement-breakpoint
ALTER TABLE "bills" ALTER COLUMN "jurisdiction" SET DEFAULT 'national';--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "politicians_canon_seed_uidx" ON "politicians" USING btree ("canon_seed_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "assembly_seat_constituency_idx_uidx" ON "assembly_seats" USING btree ("constituency_id","seat_index");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "assembly_seats_politician_idx" ON "assembly_seats" USING btree ("politician_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "assembly_seats_party_idx" ON "assembly_seats" USING btree ("party_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "assembly_seat_history_seat_idx" ON "assembly_seat_history" USING btree ("seat_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bill_vote_round_uidx" ON "bill_votes" USING btree ("bill_id","politician_id","round");--> statement-breakpoint
ALTER TABLE "assembly_seats" ADD CONSTRAINT "assembly_seats_constituency_id_constituencies_id_fk" FOREIGN KEY ("constituency_id") REFERENCES "public"."constituencies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assembly_seats" ADD CONSTRAINT "assembly_seats_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assembly_seats" ADD CONSTRAINT "assembly_seats_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assembly_seats" ADD CONSTRAINT "assembly_seats_source_election_id_elections_id_fk" FOREIGN KEY ("source_election_id") REFERENCES "public"."elections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assembly_seat_history" ADD CONSTRAINT "assembly_seat_history_seat_id_assembly_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."assembly_seats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assembly_seat_history" ADD CONSTRAINT "assembly_seat_history_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assembly_seat_history" ADD CONSTRAINT "assembly_seat_history_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assembly_seat_history" ADD CONSTRAINT "assembly_seat_history_source_election_id_elections_id_fk" FOREIGN KEY ("source_election_id") REFERENCES "public"."elections"("id") ON DELETE set null ON UPDATE no action;
