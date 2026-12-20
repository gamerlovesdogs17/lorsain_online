import type { Db } from "mongodb";
import { statePartyOrgCollection } from "@/lib/db/repositories/statePartyOrg";
import { stateRegistrationPoolCollection } from "@/lib/db/repositories/stateRegistrationPool";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { withSessionDb } from "@/lib/db/sessionDb";
import { withTerenaOpeningAdmission } from "./openingAdmission";
import { assertTerenaOpeningWorld } from "./seedEconomy";
import { terenaRegionalOrganizations } from "./rules/regionalOrganizations";
import { terenaProvincialOfficerAssignments } from "./rules/provincialAssemblies";

/** Existing regional rows are immutable seed inputs once ordinary play begins. */
export async function seedTerenaRegionalOrganizations(db: Db, now: Date) {
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid organization seed timestamp");
  const [{ default: geography }, { default: election }, { default: canon }] = await Promise.all([
    import("./data/terena_geography.json"),
    import("./data/terena_election_assembly_2026.json"),
    import("./data/terena_parties.json"),
  ]);
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { preset: 1 } }
  );
  if (state?.preset !== "2028-default")
    throw new Error("Regional Terena seed requires its native preset");
  const parties = await politicalPartiesCollection(db)
    .find({ countryId: "TER", isDefault: true }, { projection: { name: 1, sequentialId: 1 } })
    .toArray();
  const partyIds = Object.fromEntries(
    canon.parties
      .filter((row) => row.organization_type === "membership_party")
      .map((row) => {
        const matches = parties.filter((party) => party.name === row.name);
        if (
          matches.length !== 1 ||
          !Number.isSafeInteger(matches[0].sequentialId) ||
          matches[0].sequentialId < 1
        )
          throw new Error("Regional party has no unique native sequential identity");
        return [row.id, String(matches[0].sequentialId)];
      })
  );
  const plan = terenaRegionalOrganizations({
    provinceIds: geography.provinces.map((row) => row.id),
    districts: geography.constituencies,
    elections: election.constituencies,
    partyIds,
  });
  const npps = await nppsCollection(db)
    .find({ countryId: "TER", retiredAt: null }, { projection: { party: 1, homeState: 1 } })
    .toArray();
  const draftDocs = plan.flatMap((region) =>
    region.parties.map((party) => ({
      _id: party.id,
      countryId: "TER" as const,
      stateId: region.stateId,
      partyId: party.partyId,
      organization: party.organization,
      organizationUnits: party.organizationUnits,
      registration: party.registration,
      registrationShare: party.registration,
      chairId: null,
      viceChairId: null,
      treasurerId: null,
      treasury: 0,
      stateTaxRate: 0,
      politicalStrength: 0,
      nppActionPoints: 0,
      hasPresence: party.registration > 0,
      createdAt: now,
      updatedAt: now,
    }))
  );
  const officerAssignments = terenaProvincialOfficerAssignments({
    organizations: draftDocs.map((row) => ({
      _id: row._id,
      stateId: row.stateId,
      partyId: row.partyId,
    })),
    npps: npps.map((row) => ({
      id: row._id.toHexString(),
      party: row.party,
      homeState: row.homeState,
    })),
  });
  const nppIdByHex = new Map(npps.map((row) => [row._id.toHexString(), row._id] as const));
  const docs = draftDocs.map((row) => {
    const assignment = officerAssignments.find((item) => item.organizationId === row._id);
    return {
      ...row,
      ...(assignment?.chairId ? { chairId: nppIdByHex.get(assignment.chairId) ?? null } : {}),
      ...(assignment?.viceChairId
        ? { viceChairId: nppIdByHex.get(assignment.viceChairId) ?? null }
        : {}),
    };
  });
  const pools = plan.map((region) => ({
    _id: `TER_${region.stateId}`,
    countryId: "TER" as const,
    stateId: region.stateId,
    independent: region.independent,
    unregistered: region.unregistered,
    lastUpdatedTurn: 0,
    createdAt: now,
    updatedAt: now,
  }));
  const inspect = async (target: Db) => {
    const [existing, existingPools] = await Promise.all([
      statePartyOrgCollection(target)
        .find(
          { _id: { $in: docs.map((row) => row._id) } },
          { projection: { countryId: 1, stateId: 1, partyId: 1 } }
        )
        .toArray(),
      stateRegistrationPoolCollection(target)
        .find(
          { _id: { $in: pools.map((row) => row._id) } },
          { projection: { countryId: 1, stateId: 1 } }
        )
        .toArray(),
    ]);
    const expected = new Map(docs.map((row) => [row._id, row]));
    const expectedPools = new Map(pools.map((row) => [row._id, row.stateId]));
    if (
      existing.some(
        (row) =>
          row.countryId !== "TER" ||
          row.stateId !== expected.get(row._id)?.stateId ||
          row.partyId !== expected.get(row._id)?.partyId
      ) ||
      existingPools.some(
        (row) => row.countryId !== "TER" || row.stateId !== expectedPools.get(row._id)
      )
    )
      throw new Error("Regional organization seed identity conflict");
    return { organizations: existing.length, pools: existingPools.length };
  };
  const existing = await inspect(db);
  if (existing.organizations === docs.length && existing.pools === pools.length)
    return { inserted: 0, preserved: docs.length, pools: pools.length };
  await assertTerenaOpeningWorld(db);
  return withTerenaOpeningAdmission(db, () =>
    withSessionDb(db, async (tx) => {
      await assertTerenaOpeningWorld(tx);
      await inspect(tx);
      const organizations = await statePartyOrgCollection(tx).bulkWrite(
        docs.map((row) => ({
          updateOne: {
            filter: { _id: row._id },
            update: { $setOnInsert: row },
            upsert: true,
          },
        }))
      );
      await stateRegistrationPoolCollection(tx).bulkWrite(
        pools.map((row) => ({
          updateOne: {
            filter: { _id: row._id },
            update: { $setOnInsert: row },
            upsert: true,
          },
        }))
      );
      return {
        inserted: organizations.upsertedCount,
        preserved: docs.length - organizations.upsertedCount,
        pools: pools.length,
      };
    })
  );
}
