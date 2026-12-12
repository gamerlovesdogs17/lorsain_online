import { index, integer, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { politicians } from "./politicians";

export const parties = pgTable("parties", {
  id: uuid("id").primaryKey().defaultRandom(),
  canonId: text("canon_id").notNull().unique(),
  name: text("name").notNull().unique(),
  shortName: text("short_name").notNull(),
  colorHex: text("color_hex").notNull(),
  ideologyLeft: smallint("ideology_left"),
  ideologyAuth: smallint("ideology_auth"),
  foundedAt: timestamp("founded_at", { withTimezone: true }).notNull().defaultNow(),
  dissolvedAt: timestamp("dissolved_at", { withTimezone: true }),
  founderAccountId: uuid("founder_account_id").references(() => accounts.id, { onDelete: "set null" }),
  description: text("description"),
  logoKey: text("logo_key"),
  /** Wide party page banner (object storage key). */
  bannerKey: text("banner_key"),
  assemblySeats: integer("assembly_seats").notNull().default(0),
});

export const partyFactions = pgTable("party_factions", {
  id: uuid("id").primaryKey().defaultRandom(),
  partyId: uuid("party_id").notNull().references(() => parties.id, { onDelete: "cascade" }),
  canonId: text("canon_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  share: smallint("share"),
});

export const partyMemberships = pgTable(
  "party_memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    politicianId: uuid("politician_id").notNull().references(() => politicians.id, { onDelete: "cascade" }),
    partyId: uuid("party_id").notNull().references(() => parties.id, { onDelete: "cascade" }),
    factionId: uuid("faction_id").references(() => partyFactions.id, { onDelete: "set null" }),
    role: text("role").notNull().default("member"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    leftAt: timestamp("left_at", { withTimezone: true }),
  },
  (t) => [
    index("memberships_politician_idx").on(t.politicianId),
    index("memberships_party_idx").on(t.partyId),
  ],
);