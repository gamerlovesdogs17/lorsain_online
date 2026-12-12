import { createDb } from "../index";
import { parties, partyFactions, partyMemberships } from "../schema/parties";
import { provinces, constituencies, worldState } from "../schema/geography";
import { politicians } from "../schema/politicians";
import { offices, officeHolders } from "../schema/gameplay";
import { assemblySeats } from "../schema/assembly";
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

/** Idempotent canon seed — safe to re-run; never overwrites player-driven changes. */
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is required");
    process.exit(1);
  }
  const db = createDb(url);
  console.log(`Seeding ${CANON_COUNTRY.name} (idempotent)…`);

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
  console.log(`  provinces: ${CANON_PROVINCES.length}`);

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
  console.log(`  constituencies: ${CANON_CONSTITUENCIES.length}`);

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
  console.log(`  parties: ${CANON_PARTIES.length}`);

  const existingWorld = await db.select({ id: worldState.id }).from(worldState).limit(1);
  if (!existingWorld[0]) {
    await db.insert(worldState).values({
      gameDate: SCENARIO_START_DATE,
      realEpochStartedAt: new Date().toISOString(),
      tickIndex: 0,
      scenarioId: CANON_SCENARIO.id,
      metadata: {
        capital: CANON_COUNTRY.capital,
        assemblySeats: CANON_COUNTRY.assembly_seats,
        presidentialTermYears: 5,
        assemblyTermYears: 4,
      },
    });
    console.log("  world_state: created");
  } else {
    console.log("  world_state: already present (unchanged)");
  }

  // Ensure institutional office types exist
  async function ensureOffice(name: string, officeType: string, termMonths: number | null) {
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

  const assemblyOfficeId = await ensureOffice(
    "Member of the National Assembly",
    "assembly_member",
    48,
  );
  const presidentOfficeId = await ensureOffice("President of Terena", "president", 60);
  const speakerOfficeId = await ensureOffice(
    "Speaker of the National Assembly",
    "assembly_speaker",
    48,
  );

  // Canonical politicians (idempotent by canonSeedId)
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
        .where(
          and(eq(partyMemberships.politicianId, pid), isNull(partyMemberships.leftAt)),
        )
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
  console.log(
    `  politicians: ${CANON_FIGURES.length} canon figures (${insertedPoliticians} newly inserted)`,
  );

  // Disposable QA fixtures (separate from canon — never become production world identity)
  const qaFixtures = [
    {
      canonSeedId: "QA_FIXTURE_SPEAKER_ALIAS",
      fullName: "Emmett Grayne (QA)",
      slug: "emmett-grayne-qa",
      homeConstituencyId: "C001",
      backgroundArchetype: "local_council_veteran",
    },
    {
      canonSeedId: "QA_FIXTURE_LAB_BACK",
      fullName: "Sera Vollen (QA)",
      slug: "sera-vollen-qa",
      homeConstituencyId: "C006",
      backgroundArchetype: "trade_union_organiser",
    },
  ];
  for (const npc of qaFixtures) {
    const existing = await db
      .select({ id: politicians.id })
      .from(politicians)
      .where(eq(politicians.canonSeedId, npc.canonSeedId))
      .limit(1);
    if (existing[0]) continue;
    // Migrate old Phase 1 QA IDs if present
    await db.insert(politicians).values({
      fullName: npc.fullName,
      slug: npc.slug,
      isNpc: true,
      homeConstituencyId: npc.homeConstituencyId,
      backgroundArchetype: npc.backgroundArchetype,
      canonSeedId: npc.canonSeedId,
      bio: "Disposable QA fixture — not part of the canonical political world.",
    });
  }
  console.log(`  qa fixtures: ${qaFixtures.length} ensured`);

  // Assembly seats (420) — create empty seat rows, then occupy from 2026 result if vacant
  const seatSeeds = buildAssemblySeatSeeds();
  if (seatSeeds.length !== 420) {
    throw new Error(`Expected 420 assembly seats, got ${seatSeeds.length}`);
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
    if (!row) continue;

    // Only fill empty seats — never overwrite player-driven occupancy
    if (row.politicianId) continue;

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

    // Mirror into office_holders if no active assembly_member record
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
  console.log(
    `  assembly_seats: ${seatSeeds.length} (${seatsCreated} created, ${seatsOccupied} occupied from canon)`,
  );

  // Sync party.assemblySeats from live occupancy
  for (const [canonId, partyUuid] of partyIdByCanon) {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(assemblySeats)
      .where(and(eq(assemblySeats.partyId, partyUuid), isNull(assemblySeats.vacatedAt)));
    await db
      .update(parties)
      .set({ assemblySeats: count })
      .where(eq(parties.id, partyUuid));
    void canonId;
  }

  // President + Speaker office holders from roles
  async function ensureHolder(politicianCanonId: string, officeId: string) {
    const pid = politicianIdByCanon.get(politicianCanonId);
    if (!pid) return;
    const holding = await db
      .select({ id: officeHolders.id })
      .from(officeHolders)
      .where(
        and(
          eq(officeHolders.officeId, officeId),
          isNull(officeHolders.vacatedAt),
        ),
      )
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
  const speaker = CANON_FIGURES.find((f) =>
    f.roles.some((r) => r.type === "assembly_speaker"),
  );
  if (president) await ensureHolder(president.id, presidentOfficeId);
  if (speaker) await ensureHolder(speaker.id, speakerOfficeId);
  console.log(
    `  executive/leadership: president=${president?.id ?? "none"} speaker=${speaker?.id ?? "none"}`,
  );

  const occupied = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(assemblySeats)
    .where(isNull(assemblySeats.vacatedAt));
  console.log(`  verification: active seat rows with occupancy check count=${occupied[0]?.count}`);
  console.log("Seed complete.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
