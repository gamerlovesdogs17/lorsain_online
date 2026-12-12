/**
 * Canonical Terena political roster (2028 scenario start).
 * Source: packages/content/terena/terena_starting_figures.json
 * Assembly composition: terena_election_assembly_2026.json elected lists.
 */
import figuresJson from "../terena/terena_starting_figures.json" with { type: "json" };
import assembly2026 from "../terena/terena_election_assembly_2026.json" with { type: "json" };

export type CanonFigureRole = {
  type: string;
  jurisdiction_id?: string;
  constituency_id?: string;
  /** Cabinet portfolio token when type === "minister" (may be aliased). */
  portfolio?: string;
  portfolio_id?: string;
  faction_id?: string;
};

export type CanonFigure = {
  id: string;
  name: string;
  party_id: string;
  faction_id?: string;
  home_province_id?: string;
  constituency_id?: string;
  birth_date?: string;
  sex?: string;
  display_summary?: string;
  background?: string;
  ideology?: Record<string, number>;
  traits?: Record<string, number>;
  skills?: Record<string, number>;
  roles: CanonFigureRole[];
  office?: string;
};

export const CANON_FIGURES = (figuresJson as { figures: CanonFigure[] }).figures;

export const CANON_FIGURE_BY_ID: Record<string, CanonFigure> = Object.fromEntries(
  CANON_FIGURES.map((f) => [f.id, f]),
);

export type AssemblySeatSeed = {
  seatId: string;
  constituencyId: string;
  seatIndex: number;
  politicianCanonId: string;
  partyCanonId: string;
};

/** 420 seats from the canonical 2026 Assembly STV result. */
export function buildAssemblySeatSeeds(): AssemblySeatSeed[] {
  const seats: AssemblySeatSeed[] = [];
  const constituencies = (
    assembly2026 as {
      constituencies: Array<{
        constituency_id: string;
        result: { elected: string[] };
      }>;
    }
  ).constituencies;

  for (const c of constituencies) {
    c.result.elected.forEach((npcId, i) => {
      const fig = CANON_FIGURE_BY_ID[npcId];
      seats.push({
        seatId: `${c.constituency_id}-${String(i + 1).padStart(2, "0")}`,
        constituencyId: c.constituency_id,
        seatIndex: i + 1,
        politicianCanonId: npcId,
        partyCanonId: fig?.party_id ?? "PARTY_IND",
      });
    });
  }
  return seats;
}

export const CANON_ASSEMBLY_2026_PARTY_SEATS = (
  assembly2026 as { national_party_seats: Record<string, number> }
).national_party_seats;

export const CANON_ASSEMBLY_ELECTION_ID = (
  assembly2026 as { election_id: string }
).election_id;

export function slugifyCanonName(name: string, canonId: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${base}-${canonId.toLowerCase()}`;
}
