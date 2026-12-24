/**
 * seedTERCanonicalPopulation fills native NPP and office collections with Terena's cast.
 * The seed only fills missing opening records in an empty draft world.
 */
import { ObjectId, type Db } from "mongodb";
import type { NPP } from "@/lib/db/types/npp";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import type { CabinetMember } from "@/lib/db/types/cabinet";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { reserveSequentialIds } from "@/lib/db/sequentialId";
import { NPP_ECONOMY_DEFAULTS } from "@/lib/npp/economyDefaults";
import { generateDefaultPersonality } from "@/lib/npp/seedHistorical";
import canonParties from "@/lib/countries/ter/data/terena_parties.json";
import scenario from "@/lib/countries/ter/data/scenario_terena_2028.json";
import { resolveTerenaStartingPortrait } from "./portraits/service";
import { qualifiesOpeningFigureForPortrait } from "./portraits/policy";
import businessOpening from "./data/terena_corporate_opening_2028.json";
import { terenaRegularElectionOnOrAfter, terenaAssumptionDate } from "./rules/constitution";
import { terenaOpeningId } from "./openingIds";
import { terenaOpeningPresidentialFacts } from "./rules/presidentialEligibility";
export { terenaOpeningId } from "./openingIds";

export async function seedTERCanonicalPopulation(
  db: Db,
  options: {
    now: Date;
    makePersonality?: typeof generateDefaultPersonality;
    isolatedPresidentialFacts?: boolean;
  }
) {
  if (
    options.isolatedPresidentialFacts &&
    (!/^lorsain-2-dev-terena-[a-z0-9-]+$/.test(db.databaseName) ||
      !db.client.options.hosts?.length ||
      db.client.options.hosts.some(
        (host) => !["127.0.0.1", "localhost", "::1"].includes(host.host ?? "")
      ))
  )
    throw new Error(
      "Provisional presidential facts require an explicitly qualified isolated loopback target"
    );
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { preset: 1, currentTurn: 1, isActive: 1, isProcessing: 1 } }
  );
  if (
    state?.preset !== "2028-default" ||
    state.isActive === true ||
    state.isProcessing === true ||
    !Number.isSafeInteger(state.currentTurn) ||
    state.currentTurn < 0 ||
    state.currentTurn > 1 ||
    (await charactersCollection(db).countDocuments()) !== 0
  )
    throw new Error("Canonical population seed requires an empty opening 2028 draft world");
  const { loadTerenaStartingPopulation } = await import("@/lib/countries/ter/startingPopulation");
  const plan = await loadTerenaStartingPopulation();
  if (!Number.isFinite(options.now.getTime()))
    throw new Error("Opening seed timestamp must be valid");
  const expectedPeople = new Map(
    plan.people.map((person) => [terenaOpeningId("npp", person.id).toHexString(), person])
  );
  const businessPeople = new Map(
    businessOpening.leaders.map((leader) => [
      terenaOpeningId("business-npp", leader.companyId).toHexString(),
      leader.name,
    ])
  );
  const peopleIds = [...expectedPeople.keys()].map((id) => new ObjectId(id));
  const [parties, existingPeople, existingOfficials, existingCabinet] = await Promise.all([
    politicalPartiesCollection(db)
      .find(
        { countryId: "TER" },
        {
          projection: {
            _id: 1,
            name: 1,
            sequentialId: 1,
            chairId: 1,
            chairNppId: 1,
            chairNppOpeningApplied: 1,
            interimChair: 1,
            interimChairVacancy: 1,
          },
        }
      )
      .toArray(),
    nppsCollection(db)
      .find(
        { $or: [{ countryId: "TER" }, { _id: { $in: peopleIds } }] },
        { projection: { _id: 1, name: 1, countryId: 1 } }
      )
      .toArray(),
    electedOfficialsCollection(db)
      .find({ countryId: "TER" }, { projection: { _id: 1 } })
      .toArray(),
    cabinetMembersCollection(db)
      .find({ countryId: "TER" }, { projection: { _id: 1 } })
      .toArray(),
  ]);
  const partyIds = new Map(
    canonParties.parties
      .filter((p) => p.organization_type === "membership_party")
      .map((p) => {
        const matches = parties.filter((row) => row.name === p.name);
        const native = matches[0];
        if (!native) throw new Error(`Missing native party: ${p.name}`);
        if (
          matches.length !== 1 ||
          !Number.isSafeInteger(native.sequentialId) ||
          native.sequentialId < 1
        )
          throw new Error(`Invalid native party identity: ${p.name}`);
        return [p.id, String(native.sequentialId)];
      })
  );
  if (new Set(partyIds.values()).size !== partyIds.size)
    throw new Error("Native party identifiers must be distinct");
  const expectedOffices = new Set(
    plan.offices.map((office) =>
      terenaOpeningId("official", `${office.type}:${office.personId}`).toHexString()
    )
  );
  const expectedCabinet = new Set(
    plan.ministries.map((seat) => terenaOpeningId("cabinet", seat.positionId).toHexString())
  );
  if (
    existingPeople.some(
      (person) =>
        person.countryId !== "TER" ||
        (expectedPeople.get(person._id.toHexString())?.name ??
          businessPeople.get(person._id.toHexString())) !== person.name
    ) ||
    existingOfficials.some((office) => !expectedOffices.has(office._id.toHexString())) ||
    existingCabinet.some((seat) => !expectedCabinet.has(seat._id.toHexString()))
  )
    throw new Error("Draft world contains unrelated political records");
  const existingIds = new Set(existingPeople.map((person) => person._id.toHexString()));
  const missing = plan.people.filter(
    (person) => !existingIds.has(terenaOpeningId("npp", person.id).toHexString())
  );
  const sequence = await reserveSequentialIds(db, "npp", missing.length);
  const now = options.now;
  const personality = options.makePersonality ?? generateDefaultPersonality;
  const portraits = new Map(
    plan.people.flatMap((person) => {
      if (!qualifiesOpeningFigureForPortrait(person)) return [];
      const path = resolveTerenaStartingPortrait(person.id, undefined);
      return path ? [[terenaOpeningId("npp", person.id).toHexString(), path] as const] : [];
    })
  );
  const docs: NPP[] = missing.map((person, index) => {
    const presidentialFacts = options.isolatedPresidentialFacts
      ? terenaOpeningPresidentialFacts(person)
      : undefined;
    const office = plan.offices.find((row) => row.personId === person.id);
    const minister = plan.ministries.find((row) => row.personId === person.id);
    const currentOffice =
      office?.type === "president"
        ? { type: "president" }
        : office
          ? {
              type: office.type,
              state: office.provinceId,
              ...(office.type === "terAssembly" && office.constituencyId
                ? { seatsHeld: 1, constituencyId: office.constituencyId }
                : {}),
            }
          : minister
            ? { type: "parliamentaryCabinet", positionId: minister.positionId }
            : null;
    return {
      _id: terenaOpeningId("npp", person.id),
      sequentialId: sequence[index],
      countryId: "TER",
      name: person.name,
      ...(portraits.has(terenaOpeningId("npp", person.id).toHexString())
        ? { avatarUrl: portraits.get(terenaOpeningId("npp", person.id).toHexString()) }
        : {}),
      birthYear: person.birthYear,
      ...(presidentialFacts ? { terenaPresidentialFacts: presidentialFacts } : {}),
      ...(person.background ? { terenaBackground: person.background } : {}),
      gender: person.sex === "F" ? "female" : "male",
      homeState: person.home_province_id,
      policies: person.nativePolicies,
      party:
        person.party_id && person.party_id !== "PARTY_IND"
          ? partyIds.get(person.party_id)!
          : "independent",
      currentOffice,
      ...(office ? { seededForOfficeType: office.type } : {}),
      ...(person.id === plan.presidentId ? { executiveTermsServed: { TER: 2 } } : {}),
      politicalInfluence: 10,
      favorability: 50,
      personality: { ...personality(), ...person.nativePersonality },
      ...NPP_ECONOMY_DEFAULTS,
      generatedAt: now,
      retiredAt: null,
      createdAt: now,
      updatedAt: now,
    };
  });
  if (docs.length)
    await nppsCollection(db).bulkWrite(
      docs.map((doc) => ({
        updateOne: { filter: { _id: doc._id }, update: { $setOnInsert: doc }, upsert: true },
      }))
    );
  const officialDocs: ElectedOfficial[] = plan.offices.map((office) => {
    const person = expectedPeople.get(terenaOpeningId("npp", office.personId).toHexString())!;
    return {
      _id: terenaOpeningId("official", `${office.type}:${office.personId}`),
      countryId: "TER",
      officeType: office.type,
      state: office.type === "president" ? "TER" : office.provinceId,
      ...(office.type === "terAssembly" && office.constituencyId
        ? {
            constituencyId: office.constituencyId,
            seatsHeld: 1,
            electedAt: new Date(scenario.assembly.election_date),
            termEnds: new Date(scenario.assembly.term_end),
          }
        : {
            seatsHeld: office.type === "speaker" ? 0 : 1,
            termEnds: new Date(
              terenaAssumptionDate(
                office.type === "president" ? "president" : "terAssembly",
                terenaRegularElectionOnOrAfter(
                  office.type === "president" ? "president" : "terAssembly",
                  "2028-01-01"
                )
              )
            ),
          }),
      characterId: null,
      characterName: person.name,
      isNPP: true,
      nppId: terenaOpeningId("npp", person.id),
      party:
        person.party_id && person.party_id !== "PARTY_IND"
          ? partyIds.get(person.party_id)!
          : "independent",
      isAppointment: false,
      createdAt: now,
      updatedAt: now,
    };
  });
  await electedOfficialsCollection(db).bulkWrite(
    officialDocs.map((doc) => ({
      updateOne: { filter: { _id: doc._id }, update: { $setOnInsert: doc }, upsert: true },
    }))
  );
  const cabinetDocs: CabinetMember[] = plan.ministries.map((seat) => {
    const person = expectedPeople.get(terenaOpeningId("npp", seat.personId).toHexString())!;
    return {
      _id: terenaOpeningId("cabinet", seat.positionId),
      countryId: "TER",
      positionId: seat.positionId,
      characterId: null,
      characterName: person.name,
      isNPP: true,
      nppId: terenaOpeningId("npp", person.id),
      party: person.party_id ? partyIds.get(person.party_id) : "independent",
      appointedByPresidentId: terenaOpeningId("npp", plan.presidentId),
      appointedByCharacterId: null,
      appointedAt: now,
      confirmedAt: now,
      createdAt: now,
      updatedAt: now,
    };
  });
  await cabinetMembersCollection(db).bulkWrite(
    cabinetDocs.map((doc) => ({
      updateOne: { filter: { _id: doc._id }, update: { $setOnInsert: doc }, upsert: true },
    }))
  );
  const partyLeaders = plan.people.filter((person) =>
    person.roles.some((role) => role.type === "party_leader")
  );
  if (
    partyLeaders.length !== partyIds.size ||
    new Set(partyLeaders.map((person) => person.party_id)).size !== partyIds.size
  )
    throw new Error("Canonical party leadership must cover each membership party once");
  const nativeLeaders = await nppsCollection(db)
    .find(
      { _id: { $in: partyLeaders.map((person) => terenaOpeningId("npp", person.id)) } },
      { projection: { countryId: 1, party: 1, retiredAt: 1 } }
    )
    .toArray();
  const leaderById = new Map(nativeLeaders.map((person) => [person._id.toHexString(), person]));
  await politicalPartiesCollection(db).bulkWrite(
    partyLeaders.map((person) => {
      const partyId = partyIds.get(person.party_id!);
      const party = parties.find((row) => String(row.sequentialId) === partyId);
      const nppId = terenaOpeningId("npp", person.id);
      const holder = leaderById.get(nppId.toHexString());
      if (!party || !holder || holder.countryId !== "TER")
        throw new Error("Native party leader identity is missing");
      const eligible =
        !party.chairId &&
        !party.chairNppId &&
        !party.interimChair &&
        !party.interimChairVacancy &&
        holder.party === partyId &&
        !holder.retiredAt;
      return {
        updateOne: {
          filter: {
            _id: party._id,
            chairNppOpeningApplied: { $ne: true },
            chairId: party.chairId ?? null,
            chairNppId: party.chairNppId ?? null,
          },
          update: {
            $set: { chairNppOpeningApplied: true, ...(eligible ? { chairNppId: nppId } : {}) },
          },
        },
      };
    })
  );
  return {
    nppsCreated: docs.length,
    assemblySeats: plan.assemblySeats,
    nationalOffices: officialDocs.length,
    ministries: cabinetDocs.length,
    pendingRoles: plan.pendingRoles.length,
  };
}
