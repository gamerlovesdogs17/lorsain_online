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
    sourceId: `test:${id}`,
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
    subjectRelease: false,
    realPoliticianLikeness: true,
    subjectName: "Test Subject",
    attribution: "Terena Archive Studio / CC0 / Wikimedia Commons",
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
    illustrativeLikenessNotice:
      "Real politicians and public officials are shown as illustrative likenesses for fictional characters.",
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

  it("rejects missing attribution, fabricated subject release and generated provenance", () => {
    expect(
      validateTerenaPhotographicPortraitEntry(entry("TER-P-0001", { attribution: undefined })).join(
        " "
      )
    ).toContain("attribution");
    expect(
      validateTerenaPhotographicPortraitEntry(entry("TER-P-0001", { subjectName: "" })).join(" ")
    ).toContain("subjectName");
    expect(
      validateTerenaPhotographicPortraitEntry(entry("TER-P-0001", { subjectRelease: true })).join(
        " "
      )
    ).toContain("subjectRelease");
    expect(
      validateTerenaPhotographicPortraitEntry(
        entry("TER-P-0001", { provenance: "generated-fictional" as "licensed-photo" })
      ).join(" ")
    ).toContain("provenance");
    expect(
      validateTerenaPhotographicPortraitEntry(
        entry("TER-P-0001", {
          licence: "generated-fictional-work" as "CC0-1.0",
        })
      ).join(" ")
    ).toContain("licence");
    expect(
      validateTerenaPhotographicPortraitEntry(
        entry("TER-P-0002", { realPoliticianLikeness: false, subjectRelease: false })
      ).join(" ")
    ).toContain("subjectRelease");
    expect(
      validateTerenaPhotographicPortraitCatalogue({
        ...catalogue([entry("TER-P-0001")]),
        illustrativeLikenessNotice: "",
      }).join(" ")
    ).toContain("illustrativeLikenessNotice");
  });

  it("accepts versioned CC licences and enforces public-domain provenance", () => {
    const ccBy = entry("TER-P-0003", {
      licence: "CC-BY-3.0",
      licenceUrl: "https://creativecommons.org/licenses/by/3.0/",
    });
    expect(validateTerenaPhotographicPortraitEntry(ccBy)).toEqual([]);
    const publicDomain = entry("TER-P-0004", {
      licence: "public-domain",
      provenance: "public-domain-archive",
      licenceUrl: undefined,
    });
    expect(validateTerenaPhotographicPortraitEntry(publicDomain)).toEqual([]);
    expect(
      validateTerenaPhotographicPortraitEntry(
        entry("TER-P-0005", { licence: "public-domain" })
      ).join(" ")
    ).toContain("public-domain-archive");
    expect(
      validateTerenaPhotographicPortraitEntry(
        entry("TER-P-0006", { provenance: "public-domain-archive" })
      ).join(" ")
    ).toContain("public-domain");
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

  it("requires a permanent sourceId and rejects duplicate sources", () => {
    expect(
      validateTerenaPhotographicPortraitEntry(entry("TER-P-0001", { sourceId: "" })).join(" ")
    ).toContain("sourceId");
    const first = entry("TER-P-0001");
    const duplicateSource = entry("TER-P-0002", {
      sourceId: first.sourceId,
      sha256: "b".repeat(64),
    });
    expect(
      validateTerenaPhotographicPortraitCatalogue(catalogue([first, duplicateSource])).join(" ")
    ).toContain("Duplicate portrait sourceId");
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

  it("balances selection toward the least-used portrait when usage is supplied", () => {
    const femaleA = entry("TER-P-0001");
    const femaleB = entry("TER-P-0002", { gender: "female", sha256: "b".repeat(64) });
    const pool = catalogue([femaleA, femaleB]);
    const usage = new Map([["TER-P-0001", 4]]);
    const picked = selectTerenaPhotographicPortrait(pool, {
      seed: "npp-balanced",
      gender: "female",
      usage,
    });
    expect(picked?.id).toBe("TER-P-0002");
    usage.set("TER-P-0002", 4);
    expect(
      selectTerenaPhotographicPortrait(pool, { seed: "npp-balanced", gender: "female", usage })?.id
    ).toMatch(/^TER-P-000[12]$/);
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

  it("ships a valid bundled real-photo catalogue with an illustrative likeness notice", () => {
    const state = terenaPhotographicCatalogueState();
    expect(state.problems).toEqual([]);
    expect(state.catalogue.status).toBe("approved");
    expect(state.catalogue.entries.length).toBeGreaterThanOrEqual(250);
    expect(state.catalogue.illustrativeLikenessNotice?.length ?? 0).toBeGreaterThan(20);
    expect(
      state.catalogue.entries.every(
        (item) =>
          item.realPoliticianLikeness === true &&
          item.subjectRelease === false &&
          item.provenance !== ("generated-fictional" as never) &&
          (item.provenance === "licensed-photo" || item.provenance === "public-domain-archive") &&
          Boolean(item.subjectName) &&
          Boolean(item.attribution) &&
          item.bytes <= 120 * 1024
      )
    ).toBe(true);
  });
});
