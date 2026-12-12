/**
 * Canonical world seed shared by production init and local/dev seed.
 * Never inserts QA accounts, test politicians, messages, or bills.
 */
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { CANON_PARTIES } from "@lorsain/content/parties";
import { CANON_PROVINCES, CANON_CONSTITUENCIES, CANON_COUNTRY } from "@lorsain/content/geography";
import { SCENARIO_START_DATE, CANON_SCENARIO } from "@lorsain/content/scenario";
import {
  CANON_FIGURES,
  buildAssemblySeatSeeds,
  CANON_ASSEMBLY_ELECTION_ID,
  slugifyCanonName,
} from "@lorsain/content/starting-figures";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "../index";
import { parties, partyFactions, partyMemberships } from "../schema/parties";
import { provinces, constituencies, worldState } from "../schema/geography";
import { politicians } from "../schema/politicians";
import { offices, officeHolders } from "../schema/gameplay";
import { assemblySeats } from "../schema/assembly";
import { ministerialPortfolios, presidentialTerms } from "../schema/executive";

export const WORLD_INIT_META_KEY = "worldInitialized" as const;

export type CanonSeedMode = "production" | "dev";

export type CanonSeedResult = {
  provinces: number;
  constituencies: number;
  parties: number;
  politiciansInserted: number;
  politiciansTotal: number;
  seatsCreated: number;
  seatsOccupied: number;
  worldStateCreated: boolean;
  presidentCanonId: string | null;
  speakerCanonId: string | null;
};

export type WorldInitMetadata = {
  worldInitialized?: boolean;
  initSource?: string;
  productionInitializedAt?: string;
  softActiveTarget?: number;
  capital?: string;
  assemblySeats?: number;
  presidentialTermYears?: number;
  assemblyTermYears?: number;
  tickLockUntil?: string;
  tickLockHolder?: string;
  nextTickDueAt?: string;
  [key: string]: unknown;
};

export function readWorldMeta(raw: unknown): WorldInitMetadata {
  if (raw && typeof raw === "object") return raw as WorldInitMetadata;
  return {};
}

export async function isWorldInitialized(db: Database): Promise<boolean> {
  const rows = await db
    .select({ metadata: worldState.metadata })
    .from(worldState)
    .limit(1);
  if (!rows[0]) return false;
  return readWorldMeta(rows[0].metadata).worldInitialized === true;
}

const DEFAULT_PORTFOLIOS = [
  { id: "finance", name: "Minister of Finance", sortOrder: 1, levers: ["tax_progressivity", "housing_support"] },
  { id: "interior", name: "Minister of the Interior", sortOrder: 2, levers: ["policing_intensity", "immigration_openness"] },
  { id: "foreign_affairs", name: "Minister of Foreign Affairs", sortOrder: 3, levers: ["defense_spending", "immigration_openness"] },
  { id: "justice", name: "Minister of Justice", sortOrder: 4, levers: ["institutional_reform", "executive_authority"] },
  { id: "defence", name: "Minister of Defence", sortOrder: 5, levers: ["defense_spending"] },
  { id: "health", name: "Minister of Health", sortOrder: 6, levers: ["welfare_generosity", "labor_protection"] },
  { id: "education", name: "Minister of Education", sortOrder: 7, levers: ["welfare_generosity", "labor_protection"] },
  { id: "environment", name: "Minister of the Environment", sortOrder: 8, levers: ["climate_ambition"] },
] as const;

async function ensureOffice(
  db: Database,
  name: string,
  officeType: string,
  termMonths: number | null,
): Promise<string> {
  const existing = await db
    .select({ id: offices.id })
    .from(offices)
    .where(eq(offices.officeType, officeType))
    .limit(1);
  if (existing[0]) return existing[0].id;
  const [row] = await db
    .insert(offices)
    .values({
      name,
      officeType,
      jurisdiction: "national",
      isElected: true,
      termLengthMonths: termMonths,
    })
    .returning({ id: offices.id });
  return row!.id;
}

/**
 * Idempotent canonical geography, parties, NPC roster (~530), Assembly seats,
 * presidential/executive offices, portfolios, and starting calendar.
 * Does **not** insert QA fixtures, accounts, messages, or bills.
 */
export async function seedCanonWorld(
  db: Database,
  opts: { mode: CanonSeedMode; log?: (msg: string) => void } = { mode: "production" },
): Promise<CanonSeedResult> {
  const log = opts.log ?? (() => undefined);
  log(`Seeding canonical ${CANON_COUNTRY.name} (${opts.mode})…`);

  for (const p of CANON_PROVINCES) {
    await db
      .insert(provinces)
      .values({
        id: p.id,
        name: p.name,
        population: p.population,
        populationShare: String(p.population_share),
        svgPathId: p.svg_path_id,
      })
      .onConflictDoNothing();
  }
  log(`  provinces: ${CANON_PROVINCES.length}`);

  for (const c of CANON_CONSTITUENCIES) {
    await db
      .insert(constituencies)
      .values({
        id: c.id,
        districtNumber: c.district_number,
        population: c.population,
        seats: c.seats,
        pluralityProvinceId: c.plurality_province_id,
        crossesProvinceBoundaries: c.crosses_province_boundaries,
        svgPathId: c.svg_path_id,
        provinceShares: c.province_population_shares,
      })
      .onConflictDoNothing();
  }
  log(`  constituencies: ${CANON_CONSTITUENCIES.length}`);

  const partyIdByCanon = new Map<string, string>();
  for (const p of CANON_PARTIES) {
    const [row] = await db
      .insert(parties)
      .values({
        canonId: p.id,
        name: p.name,
        shortName: p.short,
        colorHex: p.color,
        description: p.position,
        assemblySeats: p.assembly_seats,
      })
      .onConflictDoNothing()
      .returning();
    const partyRow =
      row ?? (await db.query.parties.findFirst({ where: (t, { eq: e }) => e(t.canonId, p.id) }));
    if (!partyRow) continue;
    partyIdByCanon.set(p.id, partyRow.id);
    for (const f of p.factions) {
      await db
        .insert(partyFactions)
        .values({
          partyId: partyRow.id,
          canonId: f.id,
          name: f.name,
          description: f.description,
          share: Math.round(f.share * 100),
        })
        .onConflictDoNothing();
    }
  }
  log(`  parties: ${CANON_PARTIES.length}`);

  let worldStateCreated = false;
  const existingWorld = await db.select().from(worldState).limit(1);
  if (!existingWorld[0]) {
    const now = new Date();
    await db.insert(worldState).values({
      gameDate: SCENARIO_START_DATE,
      realEpochStartedAt: now.toISOString(),
      tickIndex: 0,
      scenarioId: CANON_SCENARIO.id,
      metadata: {
        capital: CANON_COUNTRY.capital,
        assemblySeats: CANON_COUNTRY.assembly_seats,
        presidentialTermYears: WORLD_CONFIG.simulation.presidentialTermYears,
        assemblyTermYears: WORLD_CONFIG.simulation.assemblyTermYears,
        softActiveTarget: WORLD_CONFIG.population.softActiveTarget,
      },
    });
    worldStateCreated = true;
    log("  world_state: created");
  } else {
    log("  world_state: already present (calendar unchanged)");
  }

  for (const p of DEFAULT_PORTFOLIOS) {
    await db
      .insert(ministerialPortfolios)
      .values({
        id: p.id,
        name: p.name,
        sortOrder: p.sortOrder,
        levers: [...p.levers],
      })
      .onConflictDoNothing();
  }
  log(`  ministerial_portfolios: ${DEFAULT_PORTFOLIOS.length} ensured`);

  const assemblyOfficeId = await ensureOffice(
    db,
    "Member of the National Assembly",
    "assembly_member",
    WORLD_CONFIG.simulation.ticksPerAssemblyTerm,
  );
  const presidentOfficeId = await ensureOffice(
    db,
    "President of Terena",
    "president",
    WORLD_CONFIG.simulation.ticksPerPresidentialTerm,
  );
  const speakerOfficeId = await ensureOffice(
    db,
    "Speaker of the National Assembly",
    "assembly_speaker",
    WORLD_CONFIG.simulation.ticksPerAssemblyTerm,
  );

  const politicianIdByCanon = new Map<string, string>();
  let insertedPoliticians = 0;
  for (const fig of CANON_FIGURES) {
    const existing = await db
      .select({ id: politicians.id })
      .from(politicians)
      .where(eq(politicians.canonSeedId, fig.id))
      .limit(1);
    let pid = existing[0]?.id;
    if (!pid) {
      const [row] = await db
        .insert(politicians)
        .values({
          fullName: fig.name,
          slug: slugifyCanonName(fig.name, fig.id),
          isNpc: true,
          activityStatus: "active",
          birthDate: fig.birth_date ?? null,
          gender: fig.sex ?? null,
          bio: fig.display_summary ?? fig.office ?? null,
          homeConstituencyId: fig.constituency_id ?? null,
          backgroundArchetype: fig.background ?? null,
          canonSeedId: fig.id,
          npcArchetype: fig.roles?.[0]?.type ?? "notable",
          npcTraits: {
            ideology: fig.ideology ?? {},
            traits: fig.traits ?? {},
            skills: fig.skills ?? {},
          },
        })
        .onConflictDoNothing()
        .returning({ id: politicians.id });
      pid = row?.id;
      if (!pid) {
        const again = await db
          .select({ id: politicians.id })
          .from(politicians)
          .where(eq(politicians.canonSeedId, fig.id))
          .limit(1);
        pid = again[0]?.id;
      } else {
        insertedPoliticians += 1;
      }
    }
    if (!pid) continue;
    politicianIdByCanon.set(fig.id, pid);

    const partyUuid = partyIdByCanon.get(fig.party_id);
    if (partyUuid) {
      const mem = await db
        .select({ id: partyMemberships.id })
        .from(partyMemberships)
        .where(and(eq(partyMemberships.politicianId, pid), isNull(partyMemberships.leftAt)))
        .limit(1);
      if (!mem[0]) {
        let role = "member";
        if (fig.roles.some((r) => r.type === "party_leader")) role = "leader";
        else if (fig.roles.some((r) => r.type === "whip")) role = "whip";
        else if (fig.roles.some((r) => r.type === "floor_leader")) role = "floor_leader";
        await db.insert(partyMemberships).values({
          politicianId: pid,
          partyId: partyUuid,
          role,
        });
      }
    }
  }
  log(
    `  politicians: ${CANON_FIGURES.length} canon figures (${insertedPoliticians} newly inserted)`,
  );

  const seatSeeds = buildAssemblySeatSeeds();
  if (seatSeeds.length !== WORLD_CONFIG.institutions.assemblySeats) {
    throw new Error(
      `Expected ${WORLD_CONFIG.institutions.assemblySeats} assembly seats, got ${seatSeeds.length}`,
    );
  }

  const assumedAt = new Date(`${SCENARIO_START_DATE}T12:00:00.000Z`);
  let seatsCreated = 0;
  let seatsOccupied = 0;

  for (const seat of seatSeeds) {
    const [created] = await db
      .insert(assemblySeats)
      .values({
        id: seat.seatId,
        constituencyId: seat.constituencyId,
        seatIndex: seat.seatIndex,
        politicianId: null,
        partyId: null,
        assumedAt: null,
        vacatedAt: null,
        sourceElectionCanonId: CANON_ASSEMBLY_ELECTION_ID,
      })
      .onConflictDoNothing()
      .returning({ id: assemblySeats.id });
    if (created) seatsCreated += 1;

    const current = await db
      .select()
      .from(assemblySeats)
      .where(eq(assemblySeats.id, seat.seatId))
      .limit(1);
    const row = current[0];
    if (!row || row.politicianId) continue;

    const pid = politicianIdByCanon.get(seat.politicianCanonId);
    const partyUuid = partyIdByCanon.get(seat.partyCanonId) ?? null;
    if (!pid) continue;

    await db
      .update(assemblySeats)
      .set({
        politicianId: pid,
        partyId: partyUuid,
        assumedAt,
        vacatedAt: null,
        sourceElectionCanonId: CANON_ASSEMBLY_ELECTION_ID,
        updatedAt: new Date(),
      })
      .where(and(eq(assemblySeats.id, seat.seatId), isNull(assemblySeats.politicianId)));
    seatsOccupied += 1;

    const holding = await db
      .select({ id: officeHolders.id })
      .from(officeHolders)
      .where(
        and(
          eq(officeHolders.politicianId, pid),
          eq(officeHolders.officeId, assemblyOfficeId),
          isNull(officeHolders.vacatedAt),
        ),
      )
      .limit(1);
    if (!holding[0]) {
      await db.insert(officeHolders).values({
        politicianId: pid,
        officeId: assemblyOfficeId,
        assumedAt,
        assumptionReason: "canon_seed",
      });
    }
  }
  log(
    `  assembly_seats: ${seatSeeds.length} (${seatsCreated} created, ${seatsOccupied} occupied from canon)`,
  );

  for (const [, partyUuid] of partyIdByCanon) {
    const seatCountRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(assemblySeats)
      .where(and(eq(assemblySeats.partyId, partyUuid), isNull(assemblySeats.vacatedAt)));
    const seatCount = Number(seatCountRows[0]?.count ?? 0);
    await db.update(parties).set({ assemblySeats: seatCount }).where(eq(parties.id, partyUuid));
  }

  async function ensureHolder(politicianCanonId: string, officeId: string) {
    const pid = politicianIdByCanon.get(politicianCanonId);
    if (!pid) return;
    const holding = await db
      .select({ id: officeHolders.id })
      .from(officeHolders)
      .where(and(eq(officeHolders.officeId, officeId), isNull(officeHolders.vacatedAt)))
      .limit(1);
    if (holding[0]) return;
    await db.insert(officeHolders).values({
      politicianId: pid,
      officeId,
      assumedAt,
      assumptionReason: "canon_seed",
    });
  }

  const president = CANON_FIGURES.find((f) => f.roles.some((r) => r.type === "president"));
  const speaker = CANON_FIGURES.find((f) => f.roles.some((r) => r.type === "assembly_speaker"));
  if (president) await ensureHolder(president.id, presidentOfficeId);
  if (speaker) await ensureHolder(speaker.id, speakerOfficeId);

  const { repairCanonicalCabinetAppointments } = await import(
    "../services/canon-officeholders-repair"
  );
  const cabinetRepair = await repairCanonicalCabinetAppointments(db);
  log(
    `  cabinet: appointed=${cabinetRepair.appointed} skippedLive=${cabinetRepair.skippedLive} missingPolitician=${cabinetRepair.missingPolitician}`,
  );

  if (president) {
    const pid = politicianIdByCanon.get(president.id);
    if (pid) {
      const liveTerm = await db
        .select({ id: presidentialTerms.id })
        .from(presidentialTerms)
        .where(and(eq(presidentialTerms.politicianId, pid), isNull(presidentialTerms.endedAt)))
        .limit(1);
      if (!liveTerm[0]) {
        await db.insert(presidentialTerms).values({
          politicianId: pid,
          termIndex: 1,
          assumedGameDate: SCENARIO_START_DATE,
          assumedAt,
          electionId: null,
        });
      }
    }
  }
  log(
    `  executive/leadership: president=${president?.id ?? "none"} speaker=${speaker?.id ?? "none"}`,
  );

  return {
    provinces: CANON_PROVINCES.length,
    constituencies: CANON_CONSTITUENCIES.length,
    parties: CANON_PARTIES.length,
    politiciansInserted: insertedPoliticians,
    politiciansTotal: CANON_FIGURES.length,
    seatsCreated,
    seatsOccupied,
    worldStateCreated,
    presidentCanonId: president?.id ?? null,
    speakerCanonId: speaker?.id ?? null,
  };
}

/** Mark world_state ready for the sim-worker (idempotent). */
export async function markWorldInitialized(
  db: Database,
  opts: { source: string; production?: boolean },
): Promise<void> {
  const rows = await db.select().from(worldState).limit(1);
  if (!rows[0]) throw new Error("world_state missing — seed canon first");
  const meta = readWorldMeta(rows[0].metadata);
  if (meta.worldInitialized === true && !opts.production) {
    // Keep existing production markers; still refresh soft target constants.
  }
  const next: WorldInitMetadata = {
    ...meta,
    worldInitialized: true,
    initSource: opts.source,
    softActiveTarget: WORLD_CONFIG.population.softActiveTarget,
    capital: meta.capital ?? CANON_COUNTRY.capital,
    assemblySeats: meta.assemblySeats ?? CANON_COUNTRY.assembly_seats,
    presidentialTermYears:
      meta.presidentialTermYears ?? WORLD_CONFIG.simulation.presidentialTermYears,
    assemblyTermYears: meta.assemblyTermYears ?? WORLD_CONFIG.simulation.assemblyTermYears,
  };
  if (opts.production && !meta.productionInitializedAt) {
    next.productionInitializedAt = new Date().toISOString();
  }
  await db
    .update(worldState)
    .set({ metadata: next })
    .where(eq(worldState.id, rows[0].id));
}
