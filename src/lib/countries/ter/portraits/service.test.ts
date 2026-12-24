import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import type { TerenaPhotographicPortraitCatalogue } from "./catalogue";
import {
  assignMissingTerenaPortraits,
  assignTerenaPhotographicPortraits,
  diagnoseTerenaPortraitCoverage,
  repairTerenaPortraits,
  replaceTerenaPortrait,
  resolveTerenaStartingPortrait,
} from "./service";

function fixtureCatalogue(): TerenaPhotographicPortraitCatalogue {
  const base = {
    bytes: 40_000,
    width: 480,
    height: 600,
    ageBand: "adult" as const,
    licence: "CC0-1.0" as const,
    creator: "Archive Studio",
    sourceUrl: "https://example.org/archive/portrait",
    provenance: "licensed-photo" as const,
    subjectRelease: true,
    realPoliticianLikeness: false as const,
    approved: true,
    approvedBy: "curator",
  };
  return {
    version: "fixture-1",
    status: "approved",
    licensingPolicy: "docs/rebase/TERENA_PHOTOGRAPHIC_PORTRAITS.md",
    entries: [
      {
        ...base,
        id: "TER-P-0001",
        path: "/portraits/terena-photo/TER-P-0001.webp",
        sha256: "a".repeat(64),
        gender: "female",
        subjectId: "NPC001",
      },
      {
        ...base,
        id: "TER-P-0002",
        path: "/portraits/terena-photo/TER-P-0002.webp",
        sha256: "b".repeat(64),
        gender: "male",
      },
    ],
  };
}

function fixture() {
  const { db, memory } = createTransactionalMemoryDb();
  const missingFemale = new ObjectId();
  const existingMale = new ObjectId();
  memory.seed("npps", [
    {
      _id: missingFemale,
      countryId: "TER",
      name: "Missing One",
      gender: "female",
      retiredAt: null,
    },
    {
      _id: existingMale,
      countryId: "TER",
      name: "Existing One",
      gender: "male",
      avatarUrl: "/portraits/terena/NPC001.webp",
      retiredAt: null,
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      name: "Retired One",
      gender: "male",
      retiredAt: new Date(),
    },
  ]);
  return { db, memory, missingFemale, existingMale };
}

describe("Terena photographic portrait service", () => {
  it("reports coverage by portrait source without modifying records", async () => {
    const { db } = fixture();
    const coverage = await diagnoseTerenaPortraitCoverage(db);
    expect(coverage).toMatchObject({
      totalActiveNpps: 2,
      missing: 1,
      legacyIllustrated: 1,
      photographic: 0,
      other: 0,
      approvedPool: 8,
      catalogueStatus: "approved",
      reservePool: 8,
      missingBeforeReplacement: 2,
    });
  });

  it("prefers an approved photographic subject binding over the legacy atlas", () => {
    const pool = fixtureCatalogue();
    expect(resolveTerenaStartingPortrait("NPC001", "/portraits/terena/NPC001.webp", pool)).toBe(
      "/portraits/terena-photo/TER-P-0001.webp"
    );
    expect(resolveTerenaStartingPortrait("NPC002", "/portraits/terena/NPC002.webp", pool)).toBe(
      "/portraits/terena/NPC002.webp"
    );
  });

  it("assigns missing portraits deterministically and never overwrites existing values", async () => {
    const { db, memory, missingFemale, existingMale } = fixture();
    const pool = fixtureCatalogue();
    const dry = await assignMissingTerenaPortraits(db, { dryRun: true, catalogue: pool });
    expect(dry).toMatchObject({ poolSize: 2, scanned: 1, assigned: 0, dryRun: true });
    expect(
      memory.collection("npps").docs.find((doc) => String(doc._id) === missingFemale.toHexString())
        ?.avatarUrl
    ).toBeUndefined();

    const applied = await assignMissingTerenaPortraits(db, { catalogue: pool });
    expect(applied).toMatchObject({ scanned: 1, assigned: 1, skippedNoPool: 0 });
    const missingDoc = memory
      .collection("npps")
      .docs.find((doc) => String(doc._id) === missingFemale.toHexString());
    expect(missingDoc?.avatarUrl).toBe("/portraits/terena-photo/TER-P-0001.webp");
    const existingDoc = memory
      .collection("npps")
      .docs.find((doc) => String(doc._id) === existingMale.toHexString());
    expect(existingDoc?.avatarUrl).toBe("/portraits/terena/NPC001.webp");

    const second = await assignMissingTerenaPortraits(db, { catalogue: pool });
    expect(second.assigned).toBe(0);
  });

  it("does nothing while the approved photographic pool is empty", async () => {
    const { db, memory, missingFemale } = fixture();
    const empty = { ...fixtureCatalogue(), status: "empty" as const, entries: [] };
    const result = await assignMissingTerenaPortraits(db, { catalogue: empty });
    expect(result.poolSize).toBe(0);
    expect(
      memory.collection("npps").docs.find((doc) => String(doc._id) === missingFemale.toHexString())
        ?.avatarUrl
    ).toBeUndefined();
  });

  it("replaces illustrated NPC portraits, keeps human portraits, and repairs reserve rows", async () => {
    const { db, memory, existingMale } = fixture();
    const humanId = new ObjectId();
    memory.seed("characters", [
      { _id: humanId, name: "Human Player", avatarUrl: "/uploads/human.png" },
    ]);
    const retiredId = new ObjectId();
    memory.seed("npps", [
      {
        _id: retiredId,
        countryId: "TER",
        name: "Reserve One",
        gender: "male",
        avatarUrl: "/portraits/terena/NPC002.webp",
        retiredAt: new Date("2026-01-01"),
      },
    ]);
    const pool = fixtureCatalogue();
    const dry = await assignTerenaPhotographicPortraits(db, {
      mode: "missing-and-illustrated",
      dryRun: true,
      catalogue: pool,
    });
    expect(dry).toMatchObject({ scanned: 2, assigned: 0, missing: 1, legacyIllustrated: 1 });
    const migrated = await assignTerenaPhotographicPortraits(db, {
      mode: "missing-and-illustrated",
      catalogue: pool,
    });
    expect(migrated.assigned).toBe(2);
    expect(migrated.reservePool).toBe(1);
    const docs = memory.collection("npps").docs;
    expect(docs.find((row) => String(row._id) === existingMale.toHexString())?.avatarUrl).toMatch(
      /^\/portraits\/terena-photo\//
    );
    expect(docs.find((row) => String(row._id) === retiredId.toHexString())?.avatarUrl).toBe(
      "/portraits/terena/NPC002.webp"
    );
    const withRetired = await assignTerenaPhotographicPortraits(db, {
      mode: "missing-and-illustrated",
      includeRetired: true,
      catalogue: pool,
    });
    expect(withRetired.assigned).toBeGreaterThanOrEqual(1);
    expect(docs.find((row) => String(row._id) === retiredId.toHexString())?.avatarUrl).toMatch(
      /^\/portraits\/terena-photo\//
    );
    expect(memory.collection("characters").docs[0]?.avatarUrl).toBe("/uploads/human.png");
    const repaired = await repairTerenaPortraits(db, { catalogue: pool });
    expect(repaired.coverageAfter.photographic).toBeGreaterThanOrEqual(2);
  });

  it("replaces one portrait only with an approved catalogue id", async () => {
    const { db, memory, existingMale } = fixture();
    const pool = fixtureCatalogue();
    const rejected = await replaceTerenaPortrait(db, {
      nppId: existingMale,
      portraitId: "TER-P-9999",
      catalogue: pool,
    });
    expect(rejected.ok).toBe(false);
    const replaced = await replaceTerenaPortrait(db, {
      nppId: existingMale,
      portraitId: "TER-P-0002",
      catalogue: pool,
    });
    expect(replaced).toMatchObject({
      ok: true,
      avatarUrl: "/portraits/terena-photo/TER-P-0002.webp",
    });
    const doc = memory
      .collection("npps")
      .docs.find((row) => String(row._id) === existingMale.toHexString());
    expect(doc?.avatarUrl).toBe("/portraits/terena-photo/TER-P-0002.webp");
    const missing = await replaceTerenaPortrait(db, {
      nppId: new ObjectId(),
      portraitId: "TER-P-0002",
      catalogue: pool,
    });
    expect(missing.ok).toBe(false);
  });
});
