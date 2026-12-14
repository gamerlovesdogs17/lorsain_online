import { describe, expect, it } from "vitest";
import { TER_WIKI_PAGES } from "./pages";
import { WIKI_SEED_PAGES } from "@/lib/seeds/wiki/pages";
import constitution from "../data/terena_constitution.json";
import { ObjectId, type Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { seedWikiPages } from "@/lib/seeds/wiki/seeder";

describe("Terena native wiki references", () => {
  it("publishes through the native wiki seeder without duplicate pages on replay", async () => {
    const db = createInMemoryDb();
    const adminId = new ObjectId();
    const result = await seedWikiPages(db as unknown as Db, adminId, { pages: TER_WIKI_PAGES });
    expect(result.inserted).toHaveLength(4);
    await seedWikiPages(db as unknown as Db, adminId, { pages: TER_WIKI_PAGES });
    expect(await db.collection("wikiPages").countDocuments()).toBe(4);
    const page = await db.collection("wikiPages").findOne({ slug: "terena-overview" });
    expect(page?.content).toContain("420");
    expect(page?.countryId).toBe("TER");
  });
  it("registers all four pages with native country scoping and valid links", () => {
    for (const page of TER_WIKI_PAGES) {
      expect(WIKI_SEED_PAGES.find((entry) => entry.slug === page.slug)).toBe(page);
      expect(page.countryId).toBe("TER");
      expect(page.content).not.toMatch(/[\u2013\u2014]/);
      for (const match of page.content.matchAll(/\]\(\/wiki\/([^)?#]+)/g))
        expect(WIKI_SEED_PAGES.some((entry) => entry.slug === match[1])).toBe(true);
    }
  });
  it("retains native careers and distinguishes canonical organizations from initialized unions", () => {
    const guide = TER_WIKI_PAGES.find((page) => page.slug === "terena-getting-started")!;
    expect(guide.content).toContain("/market?tab=stocks&exchange=TER");
    expect(guide.content).toContain("Terenan Confederation of Labor");
    expect(guide.content).toContain("does not claim that each organization");
    expect(guide.content).toContain("not yet open for character creation");
  });
  it("reconciles the published opening Assembly table without inventing independent memberships", () => {
    const text = TER_WIKI_PAGES[0].content;
    const rows = [...text.matchAll(/^\| (?!Total)(.+) \| (\d+) \|$/gm)];
    expect(rows).toHaveLength(7);
    expect(rows.reduce((sum, row) => sum + Number(row[2]), 0)).toBe(420);
    expect(text).toContain("72,000,000");
    expect(text).toContain("not a membership party");
  });
  it("publishes every constitutional clause without dropping its legal text", () => {
    const content = TER_WIKI_PAGES[1].content;
    for (const article of constitution.document.articles)
      for (const section of article.sections)
        for (const clause of section.clauses)
          expect(content).toContain(clause.text.replace(/[\u2013\u2014]/g, "-"));
  });
  it("keeps economic index units separate from monetary figures", () => {
    const content = TER_WIKI_PAGES[2].content;
    expect(content).toContain("indices, not currency amounts");
    expect(content).toContain("not additive");
    expect(content).toContain("does not specify nominal GDP");
  });
});
