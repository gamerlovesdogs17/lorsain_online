-- Phase 8: account-scoped political bookmarks (server-side; no cross-account browser bleed).
CREATE TABLE IF NOT EXISTS "political_bookmarks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "entity_id" text NOT NULL,
  "label" text NOT NULL,
  "href" text NOT NULL,
  "meta" text,
  "saved_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "political_bookmarks_account_kind_entity_uidx"
  ON "political_bookmarks" ("account_id", "kind", "entity_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "political_bookmarks_account_saved_idx"
  ON "political_bookmarks" ("account_id", "saved_at" DESC);
