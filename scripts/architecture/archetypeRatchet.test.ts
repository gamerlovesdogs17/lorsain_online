import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  countArchetypes,
  isPreservedProvenanceSource,
  findRegressions,
  isAllowedConcept,
  isScannedFile,
  lowerBaseline,
  readBaseline,
  scanRepo,
} from "./archetypeRatchet";

describe("archetype counter", () => {
  it("counts the word in any case", () => {
    expect(countArchetypes("an Archetype and ARCHETYPES, archetype")).toBe(3);
    expect(countArchetypes("bucketApprovals")).toBe(0);
  });
  it("distinguishes native world economy assignments from voter terminology", () => {
    expect(countArchetypes('const world = { economicArchetype: "market" };')).toBe(0);
    expect(countArchetypes('const world = { "economicArchetype": "planned" };')).toBe(0);
    expect(countArchetypes('const world = { economicArchetype: "voter" };')).toBe(1);
    expect(countArchetypes('const world = { voterArchetype: "market" };')).toBe(1);
    expect(countArchetypes('// economicArchetype: "market"')).toBe(1);
    expect(
      countArchetypes('const world = { economic\\u0041rchetype: "market" }; // voter archetype')
    ).toBe(1);
    expect(
      countArchetypes('const world = { economicArchetype: "market", voterArchetypes: [] };')
    ).toBe(1);
  });
  it("exempts the non-voter concepts only", () => {
    expect(isAllowedConcept("src/lib/nppAutonomy/governingArchetype.ts")).toBe(true);
    expect(isAllowedConcept("src/lib/cabinet/rules/estates.ts")).toBe(true);
    expect(isAllowedConcept("src/lib/military/arsenal.ts")).toBe(true);
    expect(isAllowedConcept("src/lib/npp/ceoArchetype.ts")).toBe(true);
    expect(
      isAllowedConcept("src/lib/migrations/entries/2026-11-11-bucket-approvals-rename.ts")
    ).toBe(true);
    expect(isAllowedConcept("src/lib/migrations/entries/2026-12-01-other.ts")).toBe(false);
    expect(isAllowedConcept("src/simulation/engine/legacyPhaseNames.ts")).toBe(true);
    expect(isAllowedConcept("src/simulation/engine/turnPhaseResumeResults.ts")).toBe(false);
    expect(isAllowedConcept("src/lib/demographics/granularElectorate.ts")).toBe(false);
    expect(isScannedFile("src/lib/demographics/granularElectorate.ts")).toBe(true);
    expect(isScannedFile("src/lib/military/arsenal.ts")).toBe(false);
  });
});

describe("archetype ratchet", () => {
  const baseline = { "a.ts": 2 };
  it("passes when counts are equal or lower", () => {
    expect(findRegressions(baseline, { "a.ts": 1 })).toEqual([]);
  });
  it("fails a higher count or a new file", () => {
    expect(findRegressions(baseline, { "a.ts": 3, "b.ts": 1 })).toEqual([
      { file: "a.ts", baseline: 2, current: 3 },
      { file: "b.ts", baseline: 0, current: 1 },
    ]);
  });
  it("lowers counts, drops cleaned files, never raises or adds", () => {
    expect(lowerBaseline({ ...baseline, "c.ts": 1 }, { "a.ts": 5, "new.ts": 9 })).toEqual({
      "a.ts": 2,
    });
  });
});

describe("repository archetype mentions", () => {
  it("do not exceed the committed baseline", () => {
    const regressions = findRegressions(readBaseline().files, scanRepo());
    expect(
      regressions,
      regressions.map((r) => `${r.file}: ${r.baseline} -> ${r.current}`).join("\n") +
        "\nDescribe voters with census buckets (dim:bucket). Only removals may lower the baseline: npm run archetypes:lower"
    ).toEqual([]);
  }, 90_000);
});

describe("immutable canonical provenance", () => {
  const paths = [
    "src/lib/countries/ter/data/terena_economy_2028.json",
    "src/lib/countries/ter/data/terena_voter_blocs_2028.json",
  ];
  it.each(paths)("accepts only the exact original bytes at %s", (path) => {
    const source = readFileSync(path, "utf8");
    expect(isPreservedProvenanceSource(path, source)).toBe(true);
    expect(() => isPreservedProvenanceSource(path, source + " ")).toThrow(
      "Preserved canonical source changed"
    );
    expect(() =>
      isPreservedProvenanceSource(path, source.replace(/archetype/i, "cohort"))
    ).toThrow();
    expect(isPreservedProvenanceSource(path + ".copy.json", source)).toBe(false);
    expect(findRegressions({}, { [path + ".copy.json"]: countArchetypes(source) })).not.toEqual([]);
    expect(isScannedFile(path)).toBe(true);
  });
  it("leaves active native voter models under the existing ratchet", () => {
    const path = "src/lib/demographics/granularElectorate.ts";
    expect(isPreservedProvenanceSource(path, "archetype")).toBe(false);
    expect(isScannedFile(path)).toBe(true);
    expect(findRegressions({}, { [path]: countArchetypes("archetype") })).toHaveLength(1);
  });
});
