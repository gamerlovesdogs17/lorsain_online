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

/** Population / activity states — independent of `isNpc`. */
export const POLITICIAN_ACTIVITY_STATUSES = [
  "active",
  "inactive",
  "reserve",
  "retired",
] as const;
export type PoliticianActivityStatus = (typeof POLITICIAN_ACTIVITY_STATUSES)[number];

export const politicians = pgTable(
  "politicians",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fullName: text("full_name").notNull(),
    slug: text("slug").notNull().unique(),
    isNpc: boolean("is_npc").notNull().default(false),
    /**
     * Stage status. Independent of `isNpc`.
     * Humans may be active | inactive | retired — never reserve, never flipped to NPC.
     */
    activityStatus: text("activity_status")
      .notNull()
      .default("active")
      .$type<PoliticianActivityStatus>(),
    birthDate: date("birth_date"),
    gender: text("gender"),
    bio: text("bio"),
    portraitKey: text("portrait_key"),
    homeConstituencyId: text("home_constituency_id"),
    /**
     * Optional bounded local support penalty after relocation when world flag is on.
     * Shape: { constituencyId, strength, appliedAt, clearsAfterElectionId? }
     */
    relocationPenalty: jsonb("relocation_penalty"),
    backgroundArchetype: text("background_archetype"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    /** Set when an NPC is moved to reserve; cleared on restore. */
    reservedAt: timestamp("reserved_at", { withTimezone: true }),
    npcTraits: jsonb("npc_traits"),
    npcArchetype: text("npc_archetype"),
    /** Stable canonical NPC identity (e.g. NPC013). Unique when present. */
    canonSeedId: text("canon_seed_id"),
  },
  (t) => [
    index("politicians_slug_idx").on(t.slug),
    index("politicians_is_npc_idx").on(t.isNpc),
    index("politicians_activity_npc_idx").on(t.activityStatus, t.isNpc),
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