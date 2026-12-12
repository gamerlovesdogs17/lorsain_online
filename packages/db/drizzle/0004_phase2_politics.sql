CREATE TABLE "campaign_action_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"election_id" uuid NOT NULL,
	"politician_id" uuid NOT NULL,
	"action_type" text NOT NULL,
	"cost" integer DEFAULT 1 NOT NULL,
	"tick_index" integer NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaign_action_log_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "election_electorates" (
	"election_id" uuid PRIMARY KEY NOT NULL,
	"constituency_id" text,
	"hidden_state" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "election_windows" (
	"election_id" uuid PRIMARY KEY NOT NULL,
	"filing_opens_at" timestamp with time zone NOT NULL,
	"filing_closes_at" timestamp with time zone NOT NULL,
	"campaign_opens_at" timestamp with time zone NOT NULL,
	"campaign_closes_at" timestamp with time zone NOT NULL,
	"voting_opens_at" timestamp with time zone NOT NULL,
	"voting_closes_at" timestamp with time zone NOT NULL,
	"title" text DEFAULT 'Assembly by-election' NOT NULL,
	"seats" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "npc_affinities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_politician_id" uuid NOT NULL,
	"to_politician_id" uuid NOT NULL,
	"affinity" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "party_leadership_candidacies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contest_id" uuid NOT NULL,
	"politician_id" uuid NOT NULL,
	"declared_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "party_leadership_contests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"party_id" uuid NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"reason" text DEFAULT 'vacancy' NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closes_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"winner_politician_id" uuid
);
--> statement-breakpoint
CREATE TABLE "party_nominations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"election_id" uuid NOT NULL,
	"party_id" uuid NOT NULL,
	"politician_id" uuid NOT NULL,
	"nominated_by_politician_id" uuid,
	"status" text DEFAULT 'approved' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "political_alliances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"politician_a_id" uuid NOT NULL,
	"politician_b_id" uuid NOT NULL,
	"label" text DEFAULT 'Working alliance' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "political_endorsements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_politician_id" uuid NOT NULL,
	"to_politician_id" uuid NOT NULL,
	"context" text DEFAULT 'general' NOT NULL,
	"election_id" uuid,
	"statement" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"withdrawn_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "campaign_action_log" ADD CONSTRAINT "campaign_action_log_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_action_log" ADD CONSTRAINT "campaign_action_log_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_electorates" ADD CONSTRAINT "election_electorates_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_electorates" ADD CONSTRAINT "election_electorates_constituency_id_constituencies_id_fk" FOREIGN KEY ("constituency_id") REFERENCES "public"."constituencies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_windows" ADD CONSTRAINT "election_windows_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "npc_affinities" ADD CONSTRAINT "npc_affinities_from_politician_id_politicians_id_fk" FOREIGN KEY ("from_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "npc_affinities" ADD CONSTRAINT "npc_affinities_to_politician_id_politicians_id_fk" FOREIGN KEY ("to_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "party_leadership_candidacies" ADD CONSTRAINT "party_leadership_candidacies_contest_id_party_leadership_contests_id_fk" FOREIGN KEY ("contest_id") REFERENCES "public"."party_leadership_contests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "party_leadership_candidacies" ADD CONSTRAINT "party_leadership_candidacies_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "party_leadership_contests" ADD CONSTRAINT "party_leadership_contests_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "party_leadership_contests" ADD CONSTRAINT "party_leadership_contests_winner_politician_id_politicians_id_fk" FOREIGN KEY ("winner_politician_id") REFERENCES "public"."politicians"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "party_nominations" ADD CONSTRAINT "party_nominations_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "party_nominations" ADD CONSTRAINT "party_nominations_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "party_nominations" ADD CONSTRAINT "party_nominations_politician_id_politicians_id_fk" FOREIGN KEY ("politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "party_nominations" ADD CONSTRAINT "party_nominations_nominated_by_politician_id_politicians_id_fk" FOREIGN KEY ("nominated_by_politician_id") REFERENCES "public"."politicians"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "political_alliances" ADD CONSTRAINT "political_alliances_politician_a_id_politicians_id_fk" FOREIGN KEY ("politician_a_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "political_alliances" ADD CONSTRAINT "political_alliances_politician_b_id_politicians_id_fk" FOREIGN KEY ("politician_b_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "political_endorsements" ADD CONSTRAINT "political_endorsements_from_politician_id_politicians_id_fk" FOREIGN KEY ("from_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "political_endorsements" ADD CONSTRAINT "political_endorsements_to_politician_id_politicians_id_fk" FOREIGN KEY ("to_politician_id") REFERENCES "public"."politicians"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "political_endorsements" ADD CONSTRAINT "political_endorsements_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "campaign_log_election_idx" ON "campaign_action_log" USING btree ("election_id");--> statement-breakpoint
CREATE UNIQUE INDEX "npc_affinity_pair_uidx" ON "npc_affinities" USING btree ("from_politician_id","to_politician_id");--> statement-breakpoint
CREATE UNIQUE INDEX "leadership_cand_uidx" ON "party_leadership_candidacies" USING btree ("contest_id","politician_id");--> statement-breakpoint
CREATE UNIQUE INDEX "party_nom_election_pol_uidx" ON "party_nominations" USING btree ("election_id","politician_id");--> statement-breakpoint
CREATE INDEX "alliances_a_idx" ON "political_alliances" USING btree ("politician_a_id");--> statement-breakpoint
CREATE INDEX "endorsements_to_idx" ON "political_endorsements" USING btree ("to_politician_id");--> statement-breakpoint
CREATE INDEX "endorsements_from_idx" ON "political_endorsements" USING btree ("from_politician_id");