import { describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { createNppCorporationShell } from "./spawnNppCorporation";

describe("explicit native corporation leadership", () => {
  it.each(["missing", "country", "region", "retired", "office", "party", "employed"])(
    "refuses %s leader without choosing a replacement",
    async (invalid) => {
      const db = createInMemoryDb();
      const id = new ObjectId();
      const person = {
        _id: id,
        countryId: invalid === "country" ? "US" : "TER",
        homeState: invalid === "region" ? "P02" : "P01",
        retiredAt: invalid === "retired" ? new Date() : null,
        currentOffice: invalid === "office" ? { type: "president" } : null,
        party: invalid === "party" ? "1" : "independent",
      };
      if (invalid !== "missing") db.seed("npps", [person]);
      if (invalid === "employed")
        db.seed("corporations", [{ _id: new ObjectId(), ceoId: id, ceoType: "npp" }]);
      await expect(
        createNppCorporationShell(db as unknown as Db, {
          name: "Test",
          type: "technology",
          countryId: "TER",
          headquartersState: "P01",
          currencyCode: "TRN",
          preset: "2028-default",
          ceoNppId: id,
          nppPartyId: "independent",
          now: new Date(),
        })
      ).rejects.toThrow(/available local business/);
      expect(await db.collection("corporations").countDocuments()).toBe(
        invalid === "employed" ? 1 : 0
      );
      expect(await db.collection("npps").countDocuments()).toBe(invalid === "missing" ? 0 : 1);
    }
  );
});
