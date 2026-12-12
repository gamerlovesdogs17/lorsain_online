import { describe, expect, it } from "vitest";
import { CANON_ISSUES, CANON_ISSUE_IDS } from "./issues";
import { CANON_POLLSTERS } from "./pollsters";
import {
  HISTORICAL_CANDIDATES_2026,
  PRESIDENTIAL_ADMINISTRATIONS,
  TERENA_HISTORY_TIMELINE,
  WORLD_HISTORY_TIMELINE,
  WORLD_INSTITUTIONS,
} from "./history";
import { TERENA_ORGANIZATIONS, WORLD_COUNTRIES, WORLD_LEADERS } from "./world-reference";
import { listVoterBlocConstituencyIds, getVoterBlocsForConstituency } from "./voter-blocs";
import { NOMINATION_RULES_PACK } from "./nomination-rules-pack";
import { CANON_CITIES } from "./cities";

describe("Phase 5C content packs", () => {
  it("loads 16 canonical issues with enrichment", () => {
    expect(CANON_ISSUES).toHaveLength(16);
    expect(CANON_ISSUE_IDS).toContain("ISS_HOUSING");
    expect(CANON_ISSUES.every((i) => i.description.length > 0)).toBe(true);
  });

  it("loads pollsters with house effects", () => {
    expect(CANON_POLLSTERS.length).toBeGreaterThanOrEqual(10);
    expect(CANON_POLLSTERS[0]!.houseEffectsByParty.PARTY_LAB).toBeTypeOf("number");
  });

  it("loads history reference packs", () => {
    expect(PRESIDENTIAL_ADMINISTRATIONS.length).toBeGreaterThanOrEqual(3);
    expect(TERENA_HISTORY_TIMELINE.length).toBeGreaterThan(10);
    expect(WORLD_HISTORY_TIMELINE.length).toBeGreaterThan(10);
    expect(WORLD_INSTITUTIONS.length).toBeGreaterThanOrEqual(3);
    expect(HISTORICAL_CANDIDATES_2026.length).toBeGreaterThan(500);
  });

  it("loads world and organization reference packs", () => {
    expect(WORLD_COUNTRIES.length).toBeGreaterThanOrEqual(40);
    expect(WORLD_LEADERS.length).toBeGreaterThanOrEqual(40);
    expect(TERENA_ORGANIZATIONS.length).toBeGreaterThanOrEqual(10);
  });

  it("loads voter blocs for all 48 constituencies", () => {
    const ids = listVoterBlocConstituencyIds();
    expect(ids).toHaveLength(48);
    const c001 = getVoterBlocsForConstituency("C001");
    expect(c001?.blocs.length).toBeGreaterThan(0);
    const weightSum = c001!.blocs.reduce((s, b) => s + b.weight, 0);
    expect(weightSum).toBeGreaterThan(0.99);
    expect(weightSum).toBeLessThan(1.01);
  });

  it("loads nomination rules and cities", () => {
    expect(NOMINATION_RULES_PACK.length).toBeGreaterThanOrEqual(6);
    expect(CANON_CITIES.length).toBe(18);
  });
});
