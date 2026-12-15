import type { Db } from "mongodb";
import type { NPP } from "@/lib/db/types/npp";
import { withWorldResetAdmission } from "@/lib/admin/resetAdmission";
import { withSessionDb } from "@/lib/db/sessionDb";
import { spawnNppCorporation } from "@/lib/admin/spawnNppCorporation";
import { issueCharter } from "@/lib/banking/charter";
import { reserveSequentialIds } from "@/lib/db/sequentialId";
import { NPP_ECONOMY_DEFAULTS } from "@/lib/npp/economyDefaults";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { corporationsCollection } from "@/lib/db/repositories/corporations";
import { corporateSectorsCollection } from "@/lib/db/repositories/corporateSectors";
import { macroMetricsCollection } from "@/lib/db/repositories/macroMetrics";
import { gameConfigCollection } from "@/lib/db/repositories/gameConfig";
import { exchangeRatesCollection } from "@/lib/db/repositories/exchangeRates";
import { ledgerEntriesCollection } from "@/lib/db/repositories/ledgerEntries";
import { assertTerenaOpeningWorld } from "./seedEconomy";
import { terenaOpeningId } from "./openingIds";
import { allocateTerenaOpeningJobs, terenaCorporateOpening } from "./rules/corporateOpening";
import snapshot from "./data/terena_provisional_economy_2028.json";
import assumptions from "./data/terena_corporate_opening_2028.json";
import monetary from "./data/terena_monetary_opening_2028.json";
import { validateTerenaMonetaryOpening } from "./rules/monetaryOpening";

/** Native companies, leadership, grants, plants and job transfers commit together. */
export async function seedTerenaCorporations(db: Db, now: Date) {
  await assertTerenaOpeningWorld(db);
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid corporate opening timestamp");
  const plan = terenaCorporateOpening(snapshot, assumptions);
  validateTerenaMonetaryOpening(monetary);
  if (
    plan.reduce((sum, row) => sum + row.capitalTrn, 0) !==
    monetary.nativeProjection.candidateGrantIncrementTrn
  )
    throw new Error("Corporate grants differ from the monetary opening increment");
  return withWorldResetAdmission(db, () =>
    withSessionDb(db, async (tx) => {
      await assertTerenaOpeningWorld(tx);
      const existing = await corporationsCollection(tx).find({ countryId: "TER" }).toArray();
      const known = new Map(
        plan.map((row) => [terenaOpeningId("corporation", row.id).toHexString(), row])
      );
      if (
        existing.some((corp) => {
          const row = known.get(corp._id.toHexString());
          return (
            !row ||
            corp.name !== row.name ||
            corp.ceoType !== "npp" ||
            !corp.ceoId?.equals(terenaOpeningId("business-npp", row.id))
          );
        })
      )
        throw new Error("Conflicting Terena corporate identities");
      if (existing.length) {
        if (existing.length !== plan.length)
          throw new Error("Incomplete opening corporate transaction; inspect before recovery");
        return { inserted: 0, preserved: existing.length };
      }
      const config = await gameConfigCollection(tx).findOne({ _id: "default" });
      if (config?.ledgerShadow !== true)
        throw new Error("Corporate opening requires native ledger witnesses");
      const quote = await exchangeRatesCollection(tx).findOne({ currencyCode: "TRN" });
      if (quote?.rate !== 2) throw new Error("Corporate opening requires the calibrated TRN quote");
      const people = await nppsCollection(tx)
        .find({ _id: { $in: plan.map((row) => terenaOpeningId("business-npp", row.id)) } })
        .toArray();
      if (people.length)
        throw new Error("Business leader identities already exist without their opening companies");
      const baselines = await macroMetricsCollection(tx).find({ countryId: "TER" }).toArray();
      const jobs = snapshot.provinces.map((region) => {
        const baseline = baselines.find((row) => row._id === region.id);
        if (!baseline?.labourEmployment)
          throw new Error("Complete native labour records must precede corporations");
        const workers = plan
          .filter((row) => row.provinceId === region.id)
          .reduce((sum, row) => sum + row.employees, 0);
        return {
          id: region.id,
          employment: allocateTerenaOpeningJobs(baseline.labourEmployment, workers),
        };
      });
      const sequentialIds = await reserveSequentialIds(tx, "npp", plan.length);
      const leaders: NPP[] = plan.map((row, index) => ({
        _id: terenaOpeningId("business-npp", row.id),
        sequentialId: sequentialIds[index],
        countryId: "TER",
        name: row.leader.name,
        homeState: row.provinceId,
        party: "independent",
        currentOffice: null,
        politicalInfluence: 10,
        favorability: 50,
        policies: { economic: 50, social: 50 },
        personality: { loyalty: 50, ambition: 50, stubbornness: 50 },
        ...NPP_ECONOMY_DEFAULTS,
        generatedAt: now,
        retiredAt: null,
        createdAt: now,
        updatedAt: now,
      }));
      await nppsCollection(tx).insertMany(leaders);
      for (const row of plan) {
        const result = await spawnNppCorporation(tx, {
          corporationId: terenaOpeningId("corporation", row.id),
          ceoNppId: terenaOpeningId("business-npp", row.id),
          name: row.name,
          type: row.sector,
          countryId: "TER",
          headquartersState: row.provinceId,
          tickerSymbol: row.leader.ticker,
          startingCapital: row.capitalTrn,
          foundedAtTurn: 0,
        });
        await corporationsCollection(tx).updateOne(
          { _id: terenaOpeningId("corporation", row.id) },
          { $set: { legalStructure: "generic_corp" } }
        );
        await corporateSectorsCollection(tx).updateOne(
          { corporationId: terenaOpeningId("corporation", row.id) },
          { $set: { workers: row.employees } }
        );
        const witness = await ledgerEntriesCollection(tx).findOne({
          txType: "corp_starting_grant",
          "legs.account": `corporation:${result.corporationId}:TRN`,
        });
        if (!witness) throw new Error("Native corporate starting-grant witness missing");
      }
      const charter = await issueCharter(
        tx,
        terenaOpeningId("corporation", assumptions.bank.companyId),
        "retail",
        "TRN",
        { skipFlagCheck: true }
      );
      if (!charter.ok)
        throw new Error(`Opening retail charter rejected: ${charter.reasons.join("; ")}`);
      await macroMetricsCollection(tx).bulkWrite(
        jobs.map((row) => ({
          updateOne: {
            filter: { _id: row.id, countryId: "TER" },
            update: { $set: { labourEmployment: row.employment } },
          },
        }))
      );
      return { inserted: plan.length, preserved: 0 };
    })
  );
}
