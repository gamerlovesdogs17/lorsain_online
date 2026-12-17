/**
 * Terena's national seats retain cross-province Assembly constituency identities.
 * terenaOpeningSeats also registers the single national presidency.
 */
import type { Seat } from "@/lib/db/types/seat";
import { buildSeatId } from "@/lib/seats/seatId";
import geography from "./data/terena_geography.json";

/** Constituencies retain their own identity even where they cross province boundaries. */
export function terenaOpeningSeats(now: Date): Seat[] {
  return [
    ...geography.constituencies.map((row) => ({
      _id: buildSeatId("TER", "terAssembly", row.id),
      countryId: "TER" as const,
      electionType: "terAssembly",
      state: row.id,
      totalSeats: row.seats,
      displayName: row.name,
      shortName: row.id,
      createdAt: now,
      updatedAt: now,
    })),
    {
      _id: buildSeatId("TER", "president", "TER"),
      countryId: "TER",
      electionType: "president",
      state: "TER",
      totalSeats: 1,
      displayName: "President of Terena",
      shortName: "President",
      createdAt: now,
      updatedAt: now,
    },
  ];
}
