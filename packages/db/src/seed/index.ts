import { createDb } from "../index";
import { parties, partyFactions } from "../schema/parties";
import { provinces, constituencies, worldState } from "../schema/geography";
import { politicians } from "../schema/politicians";
import { CANON_PARTIES } from "@lorsain/content/parties";
import { CANON_PROVINCES, CANON_CONSTITUENCIES, CANON_COUNTRY } from "@lorsain/content/geography";
import { SCENARIO_START_DATE, CANON_SCENARIO } from "@lorsain/content/scenario";
import { eq } from "drizzle-orm";

/** Idempotent canon seed — safe to re-run. */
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
      },
    });
    console.log("  world_state: created");
  } else {
    console.log("  world_state: already present (unchanged)");
  }

  // Representative NPC politicians for QA (idempotent by canonSeedId)
  const npcSeeds = [
    {
      canonSeedId: "NPC_QA_SPEAKER",
      fullName: "Emmett Grayne",
      slug: "emmett-grayne",
      partyShort: "NU",
      homeConstituencyId: "C001",
      backgroundArchetype: "local_council_veteran",
    },
    {
      canonSeedId: "NPC_QA_LAB_BACK",
      fullName: "Sera Vollen",
      slug: "sera-vollen",
      partyShort: "LAB",
      homeConstituencyId: "C006",
      backgroundArchetype: "trade_union_organiser",
    },
  ];

  for (const npc of npcSeeds) {
    const existing = await db
      .select({ id: politicians.id })
      .from(politicians)
      .where(eq(politicians.canonSeedId, npc.canonSeedId))
      .limit(1);
    if (existing[0]) continue;
    await db.insert(politicians).values({
      fullName: npc.fullName,
      slug: npc.slug,
      isNpc: true,
      homeConstituencyId: npc.homeConstituencyId,
      backgroundArchetype: npc.backgroundArchetype,
      canonSeedId: npc.canonSeedId,
      bio: "NPC placeholder for Phase 1 QA.",
    });
  }
  console.log(`  npc politicians: ${npcSeeds.length} ensured`);

  console.log("Seed complete.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
