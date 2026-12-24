import { describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { loadLatestTickerItems } from "./latestTicker";

describe("loadLatestTickerItems", () => {
  it("names the place of a race and hides national country codes", async () => {
    const db = createInMemoryDb() as unknown as Db;
    const now = new Date("2028-01-03T00:00:00Z");
    await db.collection("elections").insertMany([
      {
        _id: new ObjectId(),
        countryId: "TER",
        electionType: "president",
        state: "TER",
        status: "upcoming",
        updatedAt: now,
      },
      {
        _id: new ObjectId(),
        countryId: "TER",
        electionType: "terAssembly",
        state: "C001",
        status: "upcoming",
        updatedAt: new Date("2028-01-02T00:00:00Z"),
      },
    ]);
    const items = await loadLatestTickerItems(db, 8);
    expect(items[0]?.text).toBe("Presidential election is scheduled");
    expect(items[1]?.text).toBe("Assembly election in Darsen-Northmarch is scheduled");
    expect(items.map((item) => item.text).join(" ")).not.toMatch(/\bTER\b/);
  });
});
