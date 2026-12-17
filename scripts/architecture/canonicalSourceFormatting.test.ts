import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sources from "./terenaCanonicalSources.json";

describe("canonical source formatting provenance", () => {
  const ignored = readFileSync(".prettierignore", "utf8").split(/\r?\n/);
  it.each(Object.entries(sources))("preserves exact source bytes for %s", (path, digest) => {
    expect(ignored).toContain(path);
    expect(createHash("sha256").update(readFileSync(path)).digest("hex")).toBe(digest);
  });
});
