import { describe, expect, it } from "vitest";
import {
  buildAssemblySeatSeeds,
  CANON_ASSEMBLY_2026_PARTY_SEATS,
  CANON_FIGURES,
  CANON_FIGURE_BY_ID,
} from "./starting-figures";
import { ASSEMBLY_SEAT_TOTAL } from "./parties";
import { WORLD_CONFIG } from "./world-config";

describe("canonical Assembly roster", () => {
  it("has 420 elected seats matching constitution", () => {
    const seats = buildAssemblySeatSeeds();
    expect(seats).toHaveLength(420);
    expect(ASSEMBLY_SEAT_TOTAL).toBe(420);
    expect(new Set(seats.map((s) => s.seatId)).size).toBe(420);
  });

  it("every elected member exists in starting figures", () => {
    for (const seat of buildAssemblySeatSeeds()) {
      expect(CANON_FIGURE_BY_ID[seat.politicianCanonId], seat.politicianCanonId).toBeTruthy();
    }
  });

  it("national party seats sum to 420", () => {
    const sum = Object.values(CANON_ASSEMBLY_2026_PARTY_SEATS).reduce((a, b) => a + b, 0);
    expect(sum).toBe(420);
  });

  it("includes president and 420 assembly_member roles", () => {
    expect(CANON_FIGURES.some((f) => f.roles.some((r) => r.type === "president"))).toBe(true);
    const mps = CANON_FIGURES.filter((f) => f.roles.some((r) => r.type === "assembly_member"));
    expect(mps.length).toBe(420);
  });

  it("presidential term is five years (not four)", () => {
    expect(WORLD_CONFIG.simulation.presidentialTermYears).toBe(5);
    expect(WORLD_CONFIG.simulation.assemblyTermYears).toBe(4);
    expect(WORLD_CONFIG.simulation.ticksPerPresidentialTerm).toBe(60);
    expect(WORLD_CONFIG.simulation.ticksPerAssemblyTerm).toBe(48);
  });
});
