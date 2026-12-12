import {
  boolean,
  date,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { accounts } from "./accounts";

export const politicians = pgTable(
  "politicians",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fullName: text("full_name").notNull(),
    slug: text("slug").notNull().unique(),
    isNpc: boolean("is_npc").notNull().default(false),
    birthDate: date("birth_date"),
    gender: text("gender"),
    bio: text("bio"),
    portraitKey: text("portrait_key"),
    homeConstituencyId: text("home_constituency_id"),
    backgroundArchetype: text("background_archetype"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    npcTraits: jsonb("npc_traits"),
    npcArchetype: text("npc_archetype"),
    /** Stable canonical NPC identity (e.g. NPC013). Unique when present. */
    canonSeedId: text("canon_seed_id"),
  },
  (t) => [
    index("politicians_slug_idx").on(t.slug),
    index("politicians_is_npc_idx").on(t.isNpc),
    uniqueIndex("politicians_canon_seed_uidx").on(t.canonSeedId),
  ],
);

export const accountOwnership = pgTable(
  "account_ownership",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
    politicianId: uuid("politician_id").notNull().references(() => politicians.id, { onDelete: "cascade" }),
    acquiredAt: timestamp("acquired_at", { withTimezone: true }).notNull().defaultNow(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    transferReason: text("transfer_reason"),
  },
  (t) => [
    index("ownership_account_idx").on(t.accountId),
    index("ownership_politician_idx").on(t.politicianId),
  ],
);