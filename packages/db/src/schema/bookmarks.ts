import { index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";

export const politicalBookmarks = pgTable(
  "political_bookmarks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    entityId: text("entity_id").notNull(),
    label: text("label").notNull(),
    href: text("href").notNull(),
    meta: text("meta"),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("political_bookmarks_account_kind_entity_uidx").on(t.accountId, t.kind, t.entityId),
    index("political_bookmarks_account_saved_idx").on(t.accountId, t.savedAt),
  ],
);
