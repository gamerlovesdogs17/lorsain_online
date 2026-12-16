import type { Db } from "mongodb";
import type { StateDemographics } from "@/lib/db/types/demographics";
import { withSessionDb } from "@/lib/db/sessionDb";
import { stateDemographicsCollection } from "@/lib/db/repositories/stateDemographics";
import { demographicDefaultsCollection } from "@/lib/db/repositories/demographicDefaults";
import { assertTerenaOpeningWorld } from "./seedEconomy";
import { getTerModelForYear } from "./layer1Model";
import { withTerenaOpeningAdmission } from "./openingAdmission";
import { statesCollection } from "@/lib/db/repositories/states";
import { regionDemographicsCollection } from "@/lib/db/repositories/regionDemographics";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { totalPopulation, votingAgePopulation } from "@/lib/demographics/cohortVector";
import { resolveVotingAgeEligible } from "@/lib/constants/votingAge";

/** Live drift and durable baseline overlays have separate native owners. */
export async function seedTerenaElectorate(db: Db, now: Date): Promise<void> {
  await assertTerenaOpeningWorld(db);
  await withTerenaOpeningAdmission(db, () =>
    withSessionDb(db, async (tx) => {
      await assertTerenaOpeningWorld(tx);
      const model = getTerModelForYear(2028)!;
      const ids = Object.keys(model.census);
      const live = stateDemographicsCollection(tx),
        defaults = demographicDefaultsCollection(tx);
      const existing = await Promise.all([
        live.find({ _id: { $in: ids } }).toArray(),
        defaults.find({ _id: { $in: ids } }).toArray(),
      ]);
      if (existing.flat().some((row) => row.countryId !== "TER"))
        throw new Error("Terena electorate identity belongs to another country");
      const [regions, cohorts, world] = await Promise.all([
        statesCollection(tx)
          .find({ _id: { $in: ids }, countryId: "TER" })
          .toArray(),
        regionDemographicsCollection(tx)
          .find({ _id: { $in: ids }, countryId: "TER" })
          .toArray(),
        gameStateCollection(tx).findOne({ _id: "current" }),
      ]);
      if (regions.length !== ids.length || cohorts.length !== ids.length)
        throw new Error("Terena electorate requires all native regions and cohort stocks");
      const age = resolveVotingAgeEligible(world ?? undefined, 2028, "TER");
      const projections = regions.map((region) => {
        const cohort = cohorts.find((row) => row._id === region._id)!;
        if (totalPopulation(cohort.ages) !== region.population)
          throw new Error("Terena electorate cohort and regional population disagree");
        return { id: region._id, people: votingAgePopulation(cohort.ages, age) };
      });
      const rows: StateDemographics[] = ids.map((_id) => ({
        _id,
        countryId: "TER",
        categoryWeights: Object.fromEntries(
          model.dims.map((dim) => [dim, 100 / model.dims.length])
        ),
        lastUpdated: now,
      }));
      const ops = rows.map((row) => ({
        updateOne: { filter: { _id: row._id }, update: { $setOnInsert: row }, upsert: true },
      }));
      await live.bulkWrite(ops);
      await defaults.bulkWrite(ops);
      await statesCollection(tx).bulkWrite(
        projections.map((row) => ({
          updateOne: {
            filter: { _id: row.id, countryId: "TER", votingEligiblePopulation: { $exists: false } },
            update: { $set: { votingEligiblePopulation: row.people } },
          },
        }))
      );
    })
  );
}
