import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import {
  approvedTerenaPhotographicPortraits,
  type TerenaPhotographicPortraitCatalogue,
} from "./catalogue";
import {
  applySelectiveTerenaPortraitPolicy,
  assignMissingTerenaPortraits,
  assignTerenaPhotographicPortraits,
  bundledTerenaPhotographicCatalogue,
  diagnoseTerenaPortraitCoverage,
  reconcileTerenaLeadershipPortraits,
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
    subjectRelease: false,
    realPoliticianLikeness: true,
    subjectName: "Test Subject",
    attribution: "Archive Studio / CC0 / Wikimedia Commons",
    approved: true,
    approvedBy: "curator",
  };
  return {
    version: "fixture-1",
    status: "approved",
    licensingPolicy: "docs/rebase/TERENA_PHOTOGRAPHIC_PORTRAITS.md",
    illustrativeLikenessNotice:
      "Real politicians and public officials are shown as illustrative likenesses for fictional characters.",
    entries: [
      {
        ...base,
        id: "TER-P-0001",
        sourceId: "test:source-one",
        path: "/portraits/terena-photo/TER-P-0001.webp",
        sha256: "a".repeat(64),
        gender: "female",
        subjectId: "NPC001",
      },
      {
        ...base,
        id: "TER-P-0002",
        sourceId: "test:source-two",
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
    const bundledPool = approvedTerenaPhotographicPortraits(bundledTerenaPhotographicCatalogue());
    const coverage = await diagnoseTerenaPortraitCoverage(db);
    expect(coverage).toMatchObject({
      totalActiveNpps: 2,
      missing: 1,
      legacyIllustrated: 1,
      photographic: 0,
      other: 0,
      approvedPool: bundledPool.length,
      catalogueStatus: "approved",
      reservePool: bundledPool.filter((entry) => !entry.subjectId).length,
      missingBeforeReplacement: 2,
    });
  });

  it("prefers an approved photographic subject binding and never falls back to illustrated art", () => {
    const pool = fixtureCatalogue();
    expect(resolveTerenaStartingPortrait("NPC001", "/portraits/terena/NPC001.webp", pool)).toBe(
      "/portraits/terena-photo/TER-P-0001.webp"
    );
    const other = resolveTerenaStartingPortrait("NPC002", "/portraits/terena/NPC002.webp", pool);
    expect(other).toMatch(/^\/portraits\/terena-photo\/TER-P-000[12]\.webp$/);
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

  it("reconciles leadership portraits once and preserves photographic and human records", async () => {
    const { db, memory } = fixture();
    const pool = fixtureCatalogue();
    const leaderNpp = new ObjectId();
    const justiceNpp = new ObjectId();
    const humanId = new ObjectId();
    memory.seed("npps", [
      {
        _id: leaderNpp,
        countryId: "TER",
        name: "Leader NPP",
        gender: "female",
        avatarUrl: "/portraits/terena/NPC003.webp",
        retiredAt: null,
      },
      {
        _id: justiceNpp,
        countryId: "TER",
        name: "Justice NPP",
        gender: "male",
        avatarUrl: null,
        retiredAt: null,
      },
    ]);
    memory.seed("characters", [
      { _id: humanId, name: "Human Leader", avatarUrl: "/uploads/human.png" },
    ]);
    memory.seed("electedOfficials", [
      {
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "president",
        nppId: leaderNpp,
        avatarUrl: "/portraits/terena/NPC003.webp",
      },
      {
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "constitutional_court_justice",
        nppId: justiceNpp,
      },
      {
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "speaker",
        characterId: humanId,
        nppId: null,
      },
    ]);
    const first = await reconcileTerenaLeadershipPortraits(db, { catalogue: pool });
    expect(first).toMatchObject({ holders: 2, missingBefore: 2, assigned: 2 });
    const docs = memory.collection("npps").docs;
    const leader = docs.find((row) => String(row._id) === leaderNpp.toHexString());
    const justice = docs.find((row) => String(row._id) === justiceNpp.toHexString());
    expect(leader?.avatarUrl).toBe("/portraits/terena-photo/TER-P-0001.webp");
    expect(justice?.avatarUrl).toBe("/portraits/terena-photo/TER-P-0002.webp");
    expect(memory.collection("characters").docs[0]?.avatarUrl).toBe("/uploads/human.png");
    const second = await reconcileTerenaLeadershipPortraits(db, { catalogue: pool });
    expect(second).toMatchObject({ holders: 2, missingBefore: 0, assigned: 0 });
  });

  it("reconciles every qualifying institution and major active candidates", async () => {
    const { db, memory } = fixture();
    const pool = fixtureCatalogue();
    const ids = {
      president: new ObjectId(),
      speaker: new ObjectId(),
      cabinet: new ObjectId(),
      committeeChair: new ObjectId(),
      floorLeader: new ObjectId(),
      governor: new ObjectId(),
      justice: new ObjectId(),
      partyChair: new ObjectId(),
      statePartyChair: new ObjectId(),
      caucusChair: new ObjectId(),
      candidate: new ObjectId(),
      ordinary: new ObjectId(),
    };
    memory.seed(
      "npps",
      Object.values(ids).map((_id) => ({
        _id,
        countryId: "TER",
        name: "NPP",
        gender: "female",
        retiredAt: null,
      }))
    );
    const electionId = new ObjectId();
    memory.seed("electedOfficials", [
      { _id: new ObjectId(), countryId: "TER", officeType: "president", nppId: ids.president },
      { _id: new ObjectId(), countryId: "TER", officeType: "speaker", nppId: ids.speaker },
      { _id: new ObjectId(), countryId: "TER", officeType: "governor", nppId: ids.governor },
      {
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "constitutional_court_justice",
        nppId: ids.justice,
      },
    ]);
    memory.seed("cabinetMembers", [
      { _id: new ObjectId(), countryId: "TER", nppId: ids.cabinet, positionId: "finance" },
    ]);
    memory.seed("terenaAssemblyCommittees", [
      { _id: "finance-budget", chair: { memberId: ids.committeeChair.toHexString() } },
      { _id: "player-chair", chair: { memberId: `player:${ids.ordinary.toHexString()}` } },
    ]);
    memory.seed("terenaAssemblyLeadershipTerms", [
      {
        _id: new ObjectId(),
        countryId: "TER",
        office: "floorLeader",
        nppId: ids.floorLeader,
        endedTurn: null,
      },
      {
        _id: new ObjectId(),
        countryId: "TER",
        office: "whip",
        nppId: ids.ordinary,
        endedTurn: 12,
      },
    ]);
    memory.seed("politicalParties", [
      { _id: new ObjectId(), countryId: "TER", name: "Party", chairNppId: ids.partyChair },
    ]);
    memory.seed("statePartyOrg", [
      { _id: "TER:1:1", countryId: "TER", chairId: ids.statePartyChair },
    ]);
    memory.seed("caucuses", [
      { _id: new ObjectId(), countryId: "TER", chairNppId: ids.caucusChair },
    ]);
    memory.seed("elections", [
      { _id: electionId, countryId: "TER", seatId: "TER-president", status: "upcoming" },
    ]);
    memory.seed("electionCandidates", [
      {
        _id: new ObjectId(),
        electionId,
        status: "active",
        nppId: ids.candidate,
        countryId: "TER",
      },
    ]);
    const preview = await reconcileTerenaLeadershipPortraits(db, { dryRun: true, catalogue: pool });
    expect(preview.holders).toBe(11);
    expect(preview.wouldAssign).toBe(11);
    expect(preview.institutions).toMatchObject({
      executive: 1,
      cabinet: 1,
      assemblyLeadership: 2,
      committees: 1,
      governors: 1,
      judiciary: 1,
      partyLeadership: 1,
      provincialPartyLeadership: 1,
      factionLeadership: 1,
      electionCandidates: 1,
    });
    const applied = await reconcileTerenaLeadershipPortraits(db, { catalogue: pool });
    expect(applied.assigned).toBe(11);
    const docs = memory.collection("npps").docs;
    expect(
      docs.find((row) => String(row._id) === ids.ordinary.toHexString())?.avatarUrl
    ).toBeUndefined();
    for (const key of Object.keys(ids) as Array<keyof typeof ids>) {
      if (key === "ordinary") continue;
      expect(docs.find((row) => String(row._id) === ids[key].toHexString())?.avatarUrl).toMatch(
        /^\/portraits\/terena-photo\//
      );
    }
    expect((await reconcileTerenaLeadershipPortraits(db, { catalogue: pool })).assigned).toBe(0);
  });

  it("applies the selective policy and clears ordinary photographic portraits only", async () => {
    const { db, memory } = fixture();
    const pool = fixtureCatalogue();
    const leader = new ObjectId();
    const established = new ObjectId();
    const ordinaryPhoto = new ObjectId();
    const ordinaryMissing = new ObjectId();
    const ordinaryUpload = new ObjectId();
    const humanId = new ObjectId();
    memory.seed("npps", [
      {
        _id: leader,
        countryId: "TER",
        name: "Leader",
        gender: "male",
        avatarUrl: null,
        retiredAt: null,
      },
      {
        _id: established,
        countryId: "TER",
        name: "Established",
        gender: "female",
        avatarUrl: "/portraits/terena-photo/TER-P-0001.webp",
        retiredAt: null,
      },
      {
        _id: ordinaryPhoto,
        countryId: "TER",
        name: "Ordinary One",
        gender: "male",
        avatarUrl: "/portraits/terena-photo/TER-P-0002.webp",
        retiredAt: null,
      },
      {
        _id: ordinaryMissing,
        countryId: "TER",
        name: "Ordinary Two",
        gender: "male",
        retiredAt: null,
      },
      {
        _id: ordinaryUpload,
        countryId: "TER",
        name: "Ordinary Upload",
        gender: "male",
        avatarUrl: "/uploads/custom.png",
        retiredAt: null,
      },
    ]);
    memory.seed("electedOfficials", [
      { _id: new ObjectId(), countryId: "TER", officeType: "president", nppId: leader },
    ]);
    memory.seed("characters", [{ _id: humanId, name: "Human", avatarUrl: "/uploads/human.png" }]);
    const establishedIds = new Set([established.toHexString()]);
    const dry = await applySelectiveTerenaPortraitPolicy(db, {
      dryRun: true,
      establishedNppIds: establishedIds,
      catalogue: pool,
    });
    expect(dry).toMatchObject({
      qualifyingNpps: 2,
      qualifyingMissing: 1,
      assigned: 0,
      clearedOrdinary: 2,
    });
    const docsBefore = memory.collection("npps").docs;
    expect(
      docsBefore.find((row) => String(row._id) === ordinaryPhoto.toHexString())?.avatarUrl
    ).toBe("/portraits/terena-photo/TER-P-0002.webp");
    const applied = await applySelectiveTerenaPortraitPolicy(db, {
      establishedNppIds: establishedIds,
      catalogue: pool,
    });
    expect(applied).toMatchObject({ qualifyingNpps: 2, assigned: 1, clearedOrdinary: 2 });
    const docs = memory.collection("npps").docs;
    expect(docs.find((row) => String(row._id) === leader.toHexString())?.avatarUrl).toMatch(
      /^\/portraits\/terena-photo\//
    );
    expect(docs.find((row) => String(row._id) === established.toHexString())?.avatarUrl).toBe(
      "/portraits/terena-photo/TER-P-0001.webp"
    );
    expect(
      docs.find((row) => String(row._id) === ordinaryPhoto.toHexString())?.avatarUrl
    ).toBeUndefined();
    expect(
      docs.find((row) => String(row._id) === ordinaryMissing.toHexString())?.avatarUrl
    ).toBeUndefined();
    expect(docs.find((row) => String(row._id) === ordinaryUpload.toHexString())?.avatarUrl).toBe(
      "/uploads/custom.png"
    );
    expect(memory.collection("characters").docs[0]?.avatarUrl).toBe("/uploads/human.png");
    expect(applied.coverageAfter).toMatchObject({
      qualifyingNpps: 1,
      qualifyingMissing: 0,
      portraitlessOrdinary: 4,
      photographicOrdinary: 1,
      photographic: 2,
    });
    const second = await applySelectiveTerenaPortraitPolicy(db, {
      establishedNppIds: establishedIds,
      catalogue: pool,
    });
    expect(second).toMatchObject({ assigned: 0, clearedOrdinary: 0 });
  });

  it("repairs only qualifying officeholders unless ordinary assignment is explicit", async () => {
    const { db, memory } = fixture();
    const pool = fixtureCatalogue();
    const leader = new ObjectId();
    const ordinary = new ObjectId();
    memory.seed("npps", [
      { _id: leader, countryId: "TER", name: "Leader", gender: "female", retiredAt: null },
      { _id: ordinary, countryId: "TER", name: "Ordinary", gender: "male", retiredAt: null },
    ]);
    memory.seed("electedOfficials", [
      { _id: new ObjectId(), countryId: "TER", officeType: "president", nppId: leader },
    ]);
    await repairTerenaPortraits(db, { catalogue: pool });
    const docs = memory.collection("npps").docs;
    expect(docs.find((row) => String(row._id) === leader.toHexString())?.avatarUrl).toMatch(
      /^\/portraits\/terena-photo\//
    );
    expect(
      docs.find((row) => String(row._id) === ordinary.toHexString())?.avatarUrl
    ).toBeUndefined();
    await repairTerenaPortraits(db, { catalogue: pool, includeOrdinary: true });
    expect(docs.find((row) => String(row._id) === ordinary.toHexString())?.avatarUrl).toMatch(
      /^\/portraits\/terena-photo\//
    );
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
