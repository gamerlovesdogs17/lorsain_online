import { describe, expect, it } from "vitest";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { loadCountryTiers } from "@/lib/country/countryTier";
import { seedCountryGameStates } from "./seedCountryGameStates";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";

describe("native development country presence", () => {
  it("makes only TER present in the native registry, including exclusion of the global US host", async () => {
    const { db } = createTransactionalMemoryDb();
    await seedCountryGameStates(db, "2028-default", 2028, undefined, {
      qualification: "isolated-development",
    });
    const tiers = await loadCountryTiers(db);
    expect(tiers.registeredIds).toEqual(["TER"]);
    expect(tiers.fullSimulationIds).toEqual(["TER"]);
    expect(tiers.backgroundIds).toEqual([]);
    expect(tiers.tierOf("US")).toBe("absent");
    expect(await countryGameStatesCollection(db).findOne({ _id: "TER" })).toMatchObject({
      absentInEra: false,
      enabledForPlayers: false,
      economyPreview: false,
      status: "coming-soon",
      isActive: false,
      nextScheduledTurn: null,
    });
  });

  it("preserves changed opening clocks on replay", async () => {
    const { db } = createTransactionalMemoryDb();
    const options = { qualification: "isolated-development" as const };
    await seedCountryGameStates(db, "2028-default", 2028, undefined, options);
    await countryGameStatesCollection(db).updateOne({ _id: "TER" }, { $set: { currentTurn: 2 } });
    await seedCountryGameStates(db, "2028-default", 2028, undefined, options);
    expect((await countryGameStatesCollection(db).findOne({ _id: "TER" }))?.currentTurn).toBe(2);
  });

  it("refuses missing authored development rosters", async () => {
    const { db } = createTransactionalMemoryDb();
    await expect(
      seedCountryGameStates(db, "2027-default", 2027, undefined, {
        qualification: "isolated-development",
      })
    ).rejects.toThrow(/No authored development country roster/);
    expect(await countryGameStatesCollection(db).countDocuments()).toBe(0);
  });
});
