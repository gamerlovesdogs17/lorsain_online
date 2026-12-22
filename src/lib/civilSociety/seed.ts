/**
 * Terena civil society seed and backfill.
 *
 * Existing canonical organizations are preserved. Only missing canonical rows
 * are inserted, and union/sector constituent counts are refreshed from native
 * records without duplicating memberships or money.
 */
import type { AnyBulkWriteOperation, Db } from "mongodb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { unionsCollection } from "@/lib/db/repositories/unions";
import { corporateSectorsCollection } from "@/lib/db/repositories/corporateSectors";
import { backgroundBusinessSectorsCollection } from "@/lib/db/repositories/backgroundEconomy";
import { statesCollection } from "@/lib/db/repositories/states";
import {
  civilSocietyMembershipsCollection,
  civilSocietyOrganizationsCollection,
} from "@/lib/db/collections/civilSociety";
import type { CivilSocietyOrganization } from "@/lib/db/types/civilSociety";
import { canonicalOrganizationSeeds } from "./canonical";
import { round1 } from "./rules";

export interface CivilSocietySeedResult {
  inserted: number;
  preserved: number;
  refreshed: number;
}

export async function seedTerenaCivilSociety(
  db: Db,
  now = new Date()
): Promise<CivilSocietySeedResult> {
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const collection = civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db);
  const existing = await collection.find({ countryId: "TER" }).toArray();
  const existingIds = new Set(existing.map((row) => row.canonicalId));
  const seeds = canonicalOrganizationSeeds(now, turn);
  const ops: AnyBulkWriteOperation<CivilSocietyOrganization>[] = [];
  for (const seed of seeds) {
    if (existingIds.has(seed.canonicalId)) continue;
    ops.push({
      updateOne: {
        filter: { countryId: "TER", canonicalId: seed.canonicalId },
        update: { $setOnInsert: seed },
        upsert: true,
      },
    });
  }
  let inserted = 0;
  if (ops.length > 0) {
    const result = await collection.bulkWrite(ops);
    inserted = result.upsertedCount;
  }
  const preserved = seeds.length - inserted;
  const refreshed = await refreshCivilSocietyConstituents(db);
  return { inserted, preserved, refreshed };
}

/** Refresh native union, sector and regional constituent counts without money movement. */
export async function refreshCivilSocietyConstituents(db: Db): Promise<number> {
  const collection = civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db);
  const orgs = await collection.find({ countryId: "TER" }).toArray();
  if (orgs.length === 0) return 0;
  const [unions, sectors, backgroundSectors, states, memberships] = await Promise.all([
    unionsCollection(db)
      .find(
        { countryId: "TER" },
        {
          projection: {
            _id: 1,
            sectorType: 1,
            approval: 1,
            treasury: 1,
            duesPerWorkerAnnual: 1,
            suspended: 1,
          },
        }
      )
      .toArray(),
    corporateSectorsCollection(db)
      .find({ countryId: "TER" }, { projection: { sectorType: 1, workers: 1, unionization: 1 } })
      .toArray(),
    backgroundBusinessSectorsCollection(db)
      .find({ countryId: "TER" }, { projection: { sectorType: 1, employees: 1 } })
      .toArray(),
    statesCollection(db)
      .find({ countryId: "TER" }, { projection: { _id: 1, population: 1 } })
      .toArray(),
    civilSocietyMembershipsCollection(db)
      .aggregate<{ _id: unknown; count: number }>([
        { $match: { countryId: "TER", status: "active" } },
        { $group: { _id: "$orgId", count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);
  const explicitByOrg = new Map(
    memberships.map((row) => [String(row._id), Number(row.count) || 0])
  );
  const populationByRegion = new Map(states.map((row) => [String(row._id), row.population ?? 0]));
  const totalPopulation = states.reduce((sum, row) => sum + (row.population ?? 0), 0);
  const backgroundBySector = new Map(backgroundSectors.map((row) => [row.sectorType, row]));
  const explicitUnionizationBySector = new Map<string, { weighted: number; workers: number }>();
  for (const sector of sectors) {
    const entry = explicitUnionizationBySector.get(sector.sectorType) ?? {
      weighted: 0,
      workers: 0,
    };
    const workers = Math.max(0, sector.workers ?? 0);
    entry.weighted += workers * (sector.unionization ?? 0);
    entry.workers += workers;
    explicitUnionizationBySector.set(sector.sectorType, entry);
  }
  const unionById = new Map(unions.map((row) => [row._id.toHexString(), row]));
  const ops: AnyBulkWriteOperation<CivilSocietyOrganization>[] = [];
  for (const org of orgs) {
    const nativeUnionIds = org.linkedUnionSectorTypes
      .map((sectorType) => unions.find((row) => row.sectorType === sectorType))
      .filter((row): row is (typeof unions)[number] => Boolean(row))
      .map((row) => row._id);
    let baseConstituents = 0;
    if (org.category === "union") {
      const scoped = nativeUnionIds
        .map((id) => unionById.get(id.toHexString()))
        .filter((row): row is (typeof unions)[number] => row != null && !row.suspended);
      baseConstituents = Math.round(
        scoped.reduce((sum, union) => {
          const stats = explicitUnionizationBySector.get(union.sectorType);
          const background = backgroundBySector.get(union.sectorType);
          const workers =
            stats && stats.workers > 0
              ? (background?.employees ?? 0) + stats.workers
              : (background?.employees ?? 0);
          const density = stats && stats.workers > 0 ? stats.weighted / stats.workers : 55;
          return sum + workers * (density / 100);
        }, 0)
      );
    } else if (org.category === "media") {
      baseConstituents = org.mediaProfile?.audienceSize ?? 0;
    } else if (org.linkedSectorTypes.length > 0) {
      baseConstituents = Math.round(
        org.linkedSectorTypes.reduce((sum, sectorType) => {
          const background = backgroundBySector.get(sectorType);
          const explicit = sectors
            .filter((row) => row.sectorType === sectorType)
            .reduce((inner, row) => inner + (row.workers ?? 0), 0);
          return sum + (background?.employees ?? 0) + explicit;
        }, 0) * 0.35
      );
    } else {
      const regions = org.regionIds.length > 0 ? org.regionIds : [...populationByRegion.keys()];
      const regionPopulation = regions.reduce(
        (sum, regionId) => sum + (populationByRegion.get(regionId) ?? 0),
        0
      );
      baseConstituents = Math.round(regionPopulation * 0.018 + totalPopulation * 0.002);
    }
    const explicitMemberCount = explicitByOrg.get(org._id.toHexString()) ?? 0;
    const next = {
      linkedNativeUnionIds: nativeUnionIds,
      baseConstituents: Math.max(0, Math.round(baseConstituents)),
      explicitMemberCount,
      updatedAt: new Date(),
    };
    if (
      org.baseConstituents !== next.baseConstituents ||
      org.explicitMemberCount !== next.explicitMemberCount ||
      org.linkedNativeUnionIds.length !== nativeUnionIds.length
    ) {
      ops.push({ updateOne: { filter: { _id: org._id }, update: { $set: next } } });
    }
  }
  if (ops.length > 0) await collection.bulkWrite(ops);
  return ops.length;
}

export function unionMemberEstimateLabel(count: number): string {
  return `${Math.max(0, Math.round(count)).toLocaleString("en-US")} represented workers`;
}

export function roundedConstituents(count: number): number {
  return Math.max(0, Math.round(round1(count)));
}
