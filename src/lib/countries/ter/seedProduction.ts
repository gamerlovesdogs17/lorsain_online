import type { Db } from "mongodb";
import { withTerenaOpeningAdmission } from "./openingAdmission";
import { withSessionDb } from "@/lib/db/sessionDb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { corporationsCollection } from "@/lib/db/repositories/corporations";
import { corporateSectorsCollection } from "@/lib/db/repositories/corporateSectors";
import { producerWideEconomyBaselineCollection } from "@/lib/db/repositories/producerWideEconomyBaseline";
import { prepareTerenaOpeningProducer } from "./openingProducer";
import { terenaOpeningWholesaleBaseline } from "./rules/producerOpening";
import { statesCollection } from "@/lib/db/repositories/states";
import { commodityPricesCollection } from "@/lib/db/repositories/commodityPrices";
import { seedCommodityPrices } from "@/lib/admin/seed/seedCommodityPrices";
import { captureProducerOpening } from "@/lib/market/producerMarket/openingCapture";
import { applyProducerOpening } from "@/lib/market/producerMarket/openingApply";
import { assertTerenaOpeningWorld } from "./seedEconomy";
import opening from "./data/terena_producer_opening_2028.json";

/** Open the existing companies' physical books using the native reviewed-opening mechanism. */
export async function seedTerenaProduction(db: Db) {
  await assertTerenaOpeningWorld(db);
  return withTerenaOpeningAdmission(db, () =>
    withSessionDb(db, async (tx) => {
      await assertTerenaOpeningWorld(tx);
      const world = await gameStateCollection(tx).findOne({ _id: "current" });
      if (!world?.worldEpochId || world.currentTurn !== 0)
        throw new Error("Terena producer opening requires an explicit turn-zero world epoch");
      const companies = await corporationsCollection(tx).find({}).toArray();
      if (companies.length !== 9 || companies.some((row) => row.countryId !== "TER"))
        throw new Error("Terena producer opening requires exactly its nine native companies");
      if (world.producerOpening) {
        if (world.producerOpening.worldEpoch !== world.worldEpochId)
          throw new Error("Producer opening belongs to a different world epoch");
        return { status: "alreadyApplied" as const };
      }
      await seedCommodityPrices(tx, false, () => {}, "2028-default");
      const regions = await statesCollection(tx).find({ countryId: "TER" }).toArray();
      if (regions.length !== 21) throw new Error("Producer prices require all Terena regions");
      const prices = await commodityPricesCollection(tx).find({}).toArray();
      for (const price of prices) {
        const gaps: Record<string, number> = {};
        for (const region of regions)
          if (price.statePrices?.[region._id] == null)
            gaps[`statePrices.${region._id}`] = price.basePrice;
        if (Object.keys(gaps).length)
          await commodityPricesCollection(tx).updateOne(
            { commodity: price.commodity, turn: 0 },
            { $set: gaps }
          );
      }
      const captured = await captureProducerOpening(tx, {
        expectedWorldEpoch: world.worldEpochId,
        approvalReference: opening.approvalReference,
        requireActive: false,
      });
      if (captured.result.blockers.length || !captured.plan || !captured.planDigest)
        throw new Error(`Native producer opening blocked: ${captured.result.blockers.join(", ")}`);
      const result = await applyProducerOpening(tx, {
        plan: captured.plan,
        planDigest: captured.planDigest,
        approvedDigest: captured.planDigest,
      });
      const sites = await corporateSectorsCollection(tx).find({ countryId: "TER" }).toArray();
      const byCompany = new Map(companies.map((c) => [c._id.toHexString(), c]));
      const plans = sites.map((sector) => {
        const corporation = byCompany.get(sector.corporationId.toHexString());
        if (!corporation) throw new Error("Opening producer corporation missing");
        return prepareTerenaOpeningProducer({
          corporation,
          sector,
          worldEpoch: world.worldEpochId!,
          turn: 1,
        }).prepared.plan;
      });
      const baseline = producerWideEconomyBaselineCollection<{
        _id: string;
        [key: string]: unknown;
      }>(tx);
      if (await baseline.findOne({ _id: world.worldEpochId }))
        throw new Error("Conflicting pre-existing wholesale opening baseline");
      await baseline.insertOne({
        _id: world.worldEpochId,
        worldEpoch: world.worldEpochId,
        turn: 0,
        classification: "provisional calibration assumption",
        version: opening.version,
        ...terenaOpeningWholesaleBaseline(plans),
      });
      return result;
    })
  );
}
