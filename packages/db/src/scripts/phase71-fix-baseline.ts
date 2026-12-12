import { and, eq, sql } from "drizzle-orm";
import { createDb } from "../index";
import { statisticObservations, worldState } from "../schema";
import { ensureBaselineStatistics } from "../services/statistics-authoritative";

const url =
  process.env.QA_DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase62";
const db = createDb(url);
const [ws] = await db.select().from(worldState).limit(1);
if (!ws) throw new Error("no world");

const del = await db.execute(sql`
  delete from statistic_observations
  where source = 'simulation'
    and game_date = ${ws.gameDate}
    and geography_level = 'national'
`);
console.log("deleted simulation-at-start", del);

// Also clear any existing baseline so ensure rewrites cleanly
await db
  .delete(statisticObservations)
  .where(
    and(
      eq(statisticObservations.source, "canonical_baseline"),
      eq(statisticObservations.gameDate, ws.gameDate),
    ),
  );

const result = await ensureBaselineStatistics(db);
console.log("ensureBaselineStatistics", result);

const rows = await db
  .select({
    src: statisticObservations.source,
    ind: statisticObservations.indicator,
    v: statisticObservations.value,
  })
  .from(statisticObservations)
  .where(
    and(
      eq(statisticObservations.gameDate, ws.gameDate),
      eq(statisticObservations.indicator, "gdp_growth"),
      eq(statisticObservations.geographyLevel, "national"),
    ),
  );
console.log("at start date", rows);
process.exit(0);
