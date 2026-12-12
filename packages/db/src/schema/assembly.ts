import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { politicians } from "./politicians";
import { parties } from "./parties";
import { constituencies } from "./geography";
import { elections } from "./gameplay";

/**
 * Persistent National Assembly seats (exactly 420 under current constitution).
 * Seat identity is stable across terms; occupancy changes via election / vacancy.
 */
export const assemblySeats = pgTable(
  "assembly_seats",
  {
    id: text("id").primaryKey(), // e.g. C001-01
    constituencyId: text("constituency_id")
      .notNull()
      .references(() => constituencies.id),
    seatIndex: integer("seat_index").notNull(),
    politicianId: uuid("politician_id").references(() => politicians.id, {
      onDelete: "set null",
    }),
    partyId: uuid("party_id").references(() => parties.id, { onDelete: "set null" }),
    assumedAt: timestamp("assumed_at", { withTimezone: true }),
    vacatedAt: timestamp("vacated_at", { withTimezone: true }),
    sourceElectionCanonId: text("source_election_canon_id"),
    sourceElectionId: uuid("source_election_id").references(() => elections.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("assembly_seat_constituency_idx_uidx").on(t.constituencyId, t.seatIndex),
    index("assembly_seats_politician_idx").on(t.politicianId),
    index("assembly_seats_party_idx").on(t.partyId),
  ],
);

/** Historical occupancy of Assembly seats (vacated rows). */
export const assemblySeatHistory = pgTable(
  "assembly_seat_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seatId: text("seat_id")
      .notNull()
      .references(() => assemblySeats.id, { onDelete: "cascade" }),
    politicianId: uuid("politician_id")
      .notNull()
      .references(() => politicians.id, { onDelete: "cascade" }),
    partyId: uuid("party_id").references(() => parties.id, { onDelete: "set null" }),
    assumedAt: timestamp("assumed_at", { withTimezone: true }).notNull(),
    vacatedAt: timestamp("vacated_at", { withTimezone: true }).notNull(),
    vacancyReason: text("vacancy_reason").notNull().default("election"),
    sourceElectionId: uuid("source_election_id").references(() => elections.id, {
      onDelete: "set null",
    }),
  },
  (t) => [index("assembly_seat_history_seat_idx").on(t.seatId)],
);
