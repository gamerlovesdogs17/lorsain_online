import { describe, expect, it } from "vitest";
import {
  approvedTerenaPhotographicPortraits,
  isTerenaPhotographicPortraitPath,
  selectTerenaPhotographicPortrait,
  terenaPhotographicPortraitForSubject,
  validateTerenaPhotographicPortraitCatalogue,
  validateTerenaPhotographicPortraitEntry,
  type TerenaPhotographicPortraitCatalogue,
  type TerenaPhotographicPortraitEntry,
} from "./catalogue";
import { terenaPhotographicCatalogueState } from "./service";

function entry(
  id: string,
  overrides: Partial<TerenaPhotographicPortraitEntry> = {}
): TerenaPhotographicPortraitEntry {
  return {
    id,
    path: `/portraits/terena-photo/${id}.webp`,
    sha256: `${id.slice(-4).padStart(4, "0")}${"a".repeat(60)}`,
    bytes: 42_000,
    width: 480,
    height: 600,
    gender: "female",
    ageBand: "adult",
    licence: "CC0-1.0",
    creator: "Terena Archive Studio",
    sourceUrl: `https://example.org/archive/${id}`,
    provenance: "licensed-photo",
    subjectRelease: true,
    realPoliticianLikeness: false,
    approved: true,
    approvedBy: "curator",
    approvedAt: "2026-12-24",
    ...overrides,
  };
}

function catalogue(
  entries: TerenaPhotographicPortraitEntry[] = []
): TerenaPhotographicPortraitCatalogue {
  return {
    version: "test-1",
    status: entries.length > 0 ? "approved" : "empty",
    licensingPolicy: "docs/rebase/TERENA_PHOTOGRAPHIC_PORTRAITS.md",
    entries,
  };
}

describe("Terena photographic portrait catalogue rules", () => {
  it("accepts a complete licensed photographic entry", () => {
    expect(validateTerenaPhotographicPortraitEntry(entry("TER-P-0001"))).toEqual([]);
    expect(validateTerenaPhotographicPortraitCatalogue(catalogue([entry("TER-P-0001")]))).toEqual(
      []
    );
  });

  it("rejects missing consent, real politician likeness and unknown provenance", () => {
    expect(
      validateTerenaPhotographicPortraitEntry(entry("TER-P-0001", { subjectRelease: false })).join(
        " "
      )
    ).toContain("subjectRelease");
    expect(
      validateTerenaPhotographicPortraitEntry(
        entry("TER-P-0001", { realPoliticianLikeness: true as false })
      ).join(" ")
    ).toContain("realPoliticianLikeness");
    expect(
      validateTerenaPhotographicPortraitEntry(
        entry("TER-P-0001", { provenance: "ai-generated" as "licensed-photo" })
      ).join(" ")
    ).toContain("provenance");
  });

  it("accepts a generated fictional portrait without fabricated consent or source URL", () => {
    const generated = entry("TER-P-0009", {
      licence: "generated-fictional-work",
      provenance: "generated-fictional",
      subjectRelease: false,
      sourceUrl: undefined,
      generatedWith: "test generator",
      generatedAt: "2026-12-24",
      creator: "Test generator",
    });
    expect(validateTerenaPhotographicPortraitEntry(generated)).toEqual([]);
    expect(
      validateTerenaPhotographicPortraitEntry({ ...generated, subjectRelease: true }).join(" ")
    ).toContain("subjectRelease");
    expect(
      validateTerenaPhotographicPortraitEntry({ ...generated, generatedWith: "" }).join(" ")
    ).toContain("generatedWith");
    expect(
      validateTerenaPhotographicPortraitEntry({ ...generated, licence: "CC0-1.0" }).join(" ")
    ).toContain("generated-fictional-work");
    expect(
      validateTerenaPhotographicPortraitEntry(
        entry("TER-P-0010", { licence: "generated-fictional-work" })
      ).join(" ")
    ).not.toEqual("");
  });

  it("enforces id, path, digest, size, aspect and attribution metadata", () => {
    expect(
      validateTerenaPhotographicPortraitEntry(
        entry("TER-P-0001", { path: "/portraits/terena-photo/other.webp" })
      ).join(" ")
    ).toContain("path");
    expect(
      validateTerenaPhotographicPortraitEntry(entry("TER-P-0001", { sha256: "xyz" })).join(" ")
    ).toContain("sha256");
    expect(
      validateTerenaPhotographicPortraitEntry(entry("TER-P-0001", { bytes: 500_000 })).join(" ")
    ).toContain("bytes");
    expect(
      validateTerenaPhotographicPortraitEntry(
        entry("TER-P-0001", { width: 900, height: 400 })
      ).join(" ")
    ).not.toEqual("");
    expect(
      validateTerenaPhotographicPortraitEntry(
        entry("TER-P-0001", { licence: "CC-BY-4.0", licenceUrl: undefined })
      ).join(" ")
    ).toContain("licenceUrl");
    expect(
      validateTerenaPhotographicPortraitEntry(
        entry("TER-P-0001", { approved: true, approvedBy: "" })
      ).join(" ")
    ).toContain("approvedBy");
  });

  it("flags duplicate ids, digests and approved subjects", () => {
    const first = entry("TER-P-0001", { subjectId: "NPC001" });
    const duplicateDigest = entry("TER-P-0002", { sha256: first.sha256, subjectId: "NPC002" });
    const problems = validateTerenaPhotographicPortraitCatalogue(
      catalogue([first, duplicateDigest])
    );
    expect(problems.join(" ")).toContain("Duplicate portrait file digest");
    const duplicateSubject = entry("TER-P-0003", {
      sha256: "b".repeat(64),
      subjectId: "NPC001",
    });
    expect(
      validateTerenaPhotographicPortraitCatalogue(catalogue([first, duplicateSubject])).join(" ")
    ).toContain("Duplicate approved subjectId");
    expect(
      validateTerenaPhotographicPortraitCatalogue(
        catalogue([entry("TER-P-0001"), entry("TER-P-0001")])
      ).join(" ")
    ).toContain("Duplicate portrait id");
  });

  it("selects an approved portrait deterministically and honours gender when possible", () => {
    const female = entry("TER-P-0001");
    const male = entry("TER-P-0002", { gender: "male", sha256: "b".repeat(64) });
    const draft = entry("TER-P-0003", { approved: false, sha256: "c".repeat(64) });
    const pool = catalogue([female, male, draft]);
    expect(approvedTerenaPhotographicPortraits(pool)).toHaveLength(2);
    const first = selectTerenaPhotographicPortrait(pool, { seed: "npp-1", gender: "female" });
    const second = selectTerenaPhotographicPortrait(pool, { seed: "npp-1", gender: "female" });
    expect(first?.id).toBe("TER-P-0001");
    expect(second?.id).toBe(first?.id);
    expect(selectTerenaPhotographicPortrait(pool, { seed: "npp-2", gender: "male" })?.id).toBe(
      "TER-P-0002"
    );
    expect(selectTerenaPhotographicPortrait(catalogue(), { seed: "npp-1" })).toBeNull();
  });

  it("binds approved subjects and identifies photographic paths", () => {
    const pool = catalogue([entry("TER-P-0001", { subjectId: "NPC001" })]);
    expect(terenaPhotographicPortraitForSubject(pool, "NPC001")?.path).toBe(
      "/portraits/terena-photo/TER-P-0001.webp"
    );
    expect(terenaPhotographicPortraitForSubject(pool, "NPC002")).toBeNull();
    expect(isTerenaPhotographicPortraitPath("/portraits/terena-photo/TER-P-0001.webp")).toBe(true);
    expect(isTerenaPhotographicPortraitPath("/portraits/terena/NPC001.webp")).toBe(false);
  });

  it("ships a valid bundled catalogue with generated fictional pilot portraits", () => {
    const state = terenaPhotographicCatalogueState();
    expect(state.problems).toEqual([]);
    expect(state.catalogue.status).toBe("approved");
    expect(state.catalogue.entries.length).toBeGreaterThanOrEqual(8);
    expect(state.catalogue.entries.every((item) => item.provenance === "generated-fictional")).toBe(
      true
    );
    expect(state.catalogue.entries.every((item) => item.bytes <= 40 * 1024)).toBe(true);
  });
});
