import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  allocatePortraitId,
  assignNewPortraitIds,
  commitPortraitUpdate,
  commonsTitleFromUrl,
  nextPortraitNumber,
  resolveExistingSourceIds,
  sourceIdForAhdRow,
} from "./fetch-terena-real-portraits.mjs";

describe("Terena portrait stable identity", () => {
  it("derives one Commons title from AHD thumb URLs and entry source URLs", () => {
    expect(
      commonsTitleFromUrl(
        "https://upload.wikimedia.org/wikipedia/commons/thumb/6/68/Jane_Doe.jpg/400px-Jane_Doe.jpg"
      )
    ).toBe("File:Jane_Doe.jpg");
    expect(commonsTitleFromUrl("https://commons.wikimedia.org/wiki/File:Jane_Doe.jpg")).toBe(
      "File:Jane_Doe.jpg"
    );
    expect(
      commonsTitleFromUrl("https://upload.wikimedia.org/wikipedia/commons/a/ab/Other.png")
    ).toBe("File:Other.png");
  });

  it("binds existing ids to the same source regardless of input order", () => {
    const ahd = [
      {
        id: "b",
        url: "https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Person_B.jpg/400px-Person_B.jpg",
      },
      {
        id: "a",
        url: "https://upload.wikimedia.org/wikipedia/commons/thumb/2/22/Person_A.jpg/400px-Person_A.jpg",
      },
    ];
    const existing = [
      {
        id: "TER-P-0007",
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Person_A.jpg",
        path: "/portraits/terena-photo/TER-P-0007.webp",
      },
      {
        id: "TER-P-0340",
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Person_B.jpg",
        path: "/portraits/terena-photo/TER-P-0340.webp",
      },
    ];
    const forward = resolveExistingSourceIds(existing, ahd);
    const reversed = resolveExistingSourceIds(existing, [...ahd].reverse());
    expect(forward.repaired).toBe(2);
    expect(forward.entries.map((entry) => [entry.id, entry.sourceId])).toEqual([
      ["TER-P-0007", "ahd:a"],
      ["TER-P-0340", "ahd:b"],
    ]);
    expect(reversed.entries).toEqual(forward.entries);
    expect(forward.entries[1]?.path).toBe("/portraits/terena-photo/TER-P-0340.webp");
  });

  it("keeps already bound source ids and rejects conflicting or ambiguous sources", () => {
    const ahd = [
      { id: "a", url: "https://upload.wikimedia.org/wikipedia/commons/a/aa/Person_A.jpg" },
    ];
    const bound = resolveExistingSourceIds(
      [
        {
          id: "TER-P-0001",
          sourceId: "ahd:a",
          sourceUrl: "https://commons.wikimedia.org/wiki/File:Person_A.jpg",
        },
      ],
      ahd
    );
    expect(bound.repaired).toBe(0);
    expect(bound.entries[0]?.sourceId).toBe("ahd:a");
    expect(() =>
      resolveExistingSourceIds(
        [
          {
            id: "TER-P-0001",
            sourceId: "ahd:a",
            sourceUrl: "https://commons.wikimedia.org/wiki/File:Someone_Else.jpg",
          },
        ],
        ahd
      )
    ).toThrow(/sourceId does not match/);
    const duplicateUrl = { id: "b", url: ahd[0]!.url };
    expect(() =>
      resolveExistingSourceIds(
        [
          {
            id: "TER-P-0007",
            sourceUrl: "https://commons.wikimedia.org/wiki/File:Person_A.jpg",
          },
        ],
        [...ahd, duplicateUrl]
      )
    ).toThrow(/found 2/);
  });

  it("allocates append-only ids and never reuses gaps or failed downloads", () => {
    const existing = [{ id: "TER-P-0001" }, { id: "TER-P-0340" }, { id: "TER-P-0255" }];
    expect(nextPortraitNumber(existing)).toBe(341);
    expect(allocatePortraitId(341)).toBe("TER-P-0341");
    const successes = [{ sourceId: "ahd:new-a" }, { sourceId: "ahd:new-b" }];
    const allocated = assignNewPortraitIds(successes, nextPortraitNumber(existing));
    expect(allocated.map((item) => [item.sourceId, item.id])).toEqual([
      ["ahd:new-a", "TER-P-0341"],
      ["ahd:new-b", "TER-P-0342"],
    ]);
    const retried = assignNewPortraitIds([{ sourceId: "ahd:new-b" }], 341);
    expect(retried[0]?.id).toBe("TER-P-0341");
    expect(sourceIdForAhdRow({ id: "jane-doe" })).toBe("ahd:jane-doe");
  });

  it("commits new assets, notice and catalogue while preserving existing assets", () => {
    const root = mkdtempSync(path.join(tmpdir(), "terena-portraits-"));
    try {
      const assetRoot = path.join(root, "assets");
      const cataloguePath = path.join(root, "catalogue.json");
      const noticePath = path.join(root, "NOTICE.txt");
      mkdirSync(assetRoot, { recursive: true });
      writeFileSync(path.join(assetRoot, "TER-P-0001.webp"), "existing-photo");
      writeFileSync(cataloguePath, JSON.stringify({ entries: [{ id: "TER-P-0001" }] }));
      writeFileSync(noticePath, "old notice");
      const newEntries = [
        { entry: { id: "TER-P-0341" }, output: Buffer.from("new-photo") },
        { entry: { id: "TER-P-0342" }, output: Buffer.from("second-photo") },
      ];
      const catalogue = {
        version: "new",
        entries: [{ id: "TER-P-0001", sourceId: "ahd:one" }, { id: "TER-P-0341" }],
      };
      commitPortraitUpdate({
        assetRoot,
        cataloguePath,
        noticePath,
        newEntries,
        catalogue,
        notice: "new notice",
        pid: 1234,
      });
      expect(readFileSync(path.join(assetRoot, "TER-P-0001.webp"), "utf8")).toBe("existing-photo");
      expect(readFileSync(path.join(assetRoot, "TER-P-0341.webp"), "utf8")).toBe("new-photo");
      expect(JSON.parse(readFileSync(cataloguePath, "utf8"))).toEqual(catalogue);
      expect(readFileSync(noticePath, "utf8")).toBe("new notice");

      rmSync(cataloguePath);
      mkdirSync(cataloguePath);
      expect(() =>
        commitPortraitUpdate({
          assetRoot,
          cataloguePath,
          noticePath,
          newEntries: [{ entry: { id: "TER-P-0343" }, output: Buffer.from("third-photo") }],
          catalogue,
          notice: "broken notice",
          pid: 9999,
        })
      ).toThrow();
      expect(existsSync(path.join(assetRoot, "TER-P-0343.webp"))).toBe(false);
      expect(readFileSync(path.join(assetRoot, "TER-P-0341.webp"), "utf8")).toBe("new-photo");
      expect(readFileSync(noticePath, "utf8")).toBe("new notice");
      expect(existsSync(`${noticePath}.tmp-9999`)).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
